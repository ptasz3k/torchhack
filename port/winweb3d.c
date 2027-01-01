/* winweb3d.c - NetHack 5.0 window port speaking JSON lines over stdio.
 * NetHack may be freely redistributed.  See license for details.
 *
 * Output: one JSON object per line on stdout.  Requests carry an "id" and
 * block until a line "<id> <payload>" with the same id arrives on stdin.
 * In the WebAssembly build Module.web3dRead() supplies that line instead. */

#include "hack.h"
#include "func_tab.h"
#include "dlb.h"

#ifdef __EMSCRIPTEN__
#include <emscripten.h>
/* suspends the engine (Asyncify) until the page has an answer */
EM_ASYNC_JS(int, web3d_read, (char *buf, int len), {
    const s = await Module.web3dRead();
    const n = Math.min(s.length, len - 1);
    for (let i = 0; i < n; i++)
        HEAPU8[buf + i] = s.charCodeAt(i) & 255;
    HEAPU8[buf + n] = 0;
    return 1;
});
#define READLINE(b) web3d_read(b, (int) sizeof b)
#else
#define READLINE(b) (fgets(b, (int) sizeof b, stdin) != 0)
#endif

#define MAXWIN 64
#define BUFLINE 4096

struct w3item {
    anything id;
    char ch, gch;
    int attr, clr, glyph;
    unsigned flags;
    char *str;
    struct w3item *next;
};
struct w3win {
    int type; /* 0 = free */
    boolean menu;
    char *prompt;
    struct w3item *head, *tail;
};

static struct w3win wins3[MAXWIN];
static int reqid = 0, curx = -1, cury = -1;
static char stvals[MAXBLSTATS][BUFSZ];
static boolean stenabled[MAXBLSTATS];
static long stcond = 0L;
static char lastvis[COLNO * ROWNO + 1];
static char *lastinv = 0;

struct window_procs web3d_procs;

/* ---- output helpers ---- */
static void
js(const char *s)
{
    const unsigned char *p = (const unsigned char *) (s ? s : "");

    putchar('"');
    for (; *p; p++) {
        if (*p == '"' || *p == '\\')
            printf("\\%c", *p);
        else if (*p < 32 || *p > 126)
            printf("\\u%04x", *p);
        else
            putchar(*p);
    }
    putchar('"');
}

static void
simple(const char *type, const char *str)
{
    printf("{\"t\":\"%s\",\"s\":", type);
    js(str);
    puts("}");
}

/* wait for "<id> payload"; returns payload or NULL on hangup */
static char *
answer(int id)
{
    static char buf[BUFLINE];
    char *p;

    fflush(stdout);
    while (READLINE(buf)) {
        if ((p = strchr(buf, '\n')) != 0)
            *p = '\0';
        if (atoi(buf) != id || (p = strchr(buf, ' ')) == 0)
            continue;
        return p + 1;
    }
#ifdef HANGUPHANDLING
    hangup(0); /* server is gone: save the game and leave */
#endif
    return (char *) 0;
}

static int
begin_req(const char *kind)
{
    printf("{\"t\":\"req\",\"id\":%d,\"kind\":\"%s\"", ++reqid, kind);
    return reqid;
}

/* ---- world snapshots ---- */
static int
cmap_of(const glyph_info *gp_)
{
    int s = gp_->gm.sym.symidx - SYM_OFF_P;

    return (s >= 0 && s < MAXPCHARS) ? s : -1;
}

/* what the hero knows to be underneath whatever is displayed at x,y */
static int
terrain_at(coordxy x, coordxy y)
{
    struct trap *t;
    glyph_info ginf;

    if (!isok(x, y) || !levl[x][y].seenv || u.uswallow)
        return -1;
    if ((t = t_at(x, y)) != 0 && t->tseen)
        map_glyphinfo(x, y, trap_to_glyph(t), 0, &ginf);
    else
        map_glyphinfo(x, y, back_to_glyph(x, y), 0, &ginf);
    return cmap_of(&ginf);
}

static const char *
theme(void)
{
    return Is_rogue_level(&u.uz) ? "rogue"
           : In_sokoban(&u.uz) ? "sokoban"
             : In_mines(&u.uz) ? "mines"
               : Is_knox(&u.uz) ? "knox"
                 : In_endgame(&u.uz) ? "astral"
                   : In_quest(&u.uz) ? "quest"
                     : In_hell(&u.uz) ? "hell"
                       : "main";
}

static void
send_vis(void)
{
    char v[COLNO * ROWNO + 1];
    int x, y, n = 0;

    for (y = 0; y < ROWNO; y++)
        for (x = 0; x < COLNO; x++)
            v[n++] = (x > 0 && cansee(x, y)) ? '1' : '0';
    v[n] = '\0';
    if (strcmp(v, lastvis)) {
        Strcpy(lastvis, v);
        printf("{\"t\":\"vis\",\"v\":\"%s\"}\n", v);
    }
}

/* what the hero would call this type; never leaks the identity of something
 * not yet discovered */
static const char *
typname(int otyp)
{
    if (otyp < 0 || otyp >= NUM_OBJECTS)
        return "";
    return (objects[otyp].oc_name_known || !OBJ_DESCR(objects[otyp]))
               ? OBJ_NAME(objects[otyp]) : OBJ_DESCR(objects[otyp]);
}

/* autopickup setting, for the settings window */
static void
send_opt(void)
{
    static char last[MAXOCLASSES + 2];
    char b[MAXOCLASSES + 2];
    int i, n = 0;

    b[n++] = flags.pickup ? '1' : '0';
    for (i = 0; i < MAXOCLASSES && flags.pickup_types[i]; i++)
        b[n++] = def_oc_syms[(int) flags.pickup_types[i]].sym;
    b[n] = '\0';
    if (strcmp(b, last)) {
        Strcpy(last, b);
        printf("{\"t\":\"opt\",\"pickup\":%c,\"types\":", b[0]);
        js(b + 1);
        puts("}");
    }
}

/* "o1 $?!": autopickup on, only these classes (none = everything) */
static void
set_opt(const char *p)
{
    int n = 0, oc;

    flags.pickup = (p[1] == '1');
    for (p += 2; *p && n < MAXOCLASSES - 1; p++)
        if (*p != ' ' && (oc = def_char_to_objclass(*p)) != MAXOCLASSES
            && !memchr(flags.pickup_types, oc, n))
            flags.pickup_types[n++] = (char) oc;
    flags.pickup_types[n] = '\0';
}

static void
send_inv(void)
{
    struct obj *o;
    char tmp[BUFSZ];
    size_t cap = 256, len = 0;
    char *b, *nm;

    for (o = gi.invent; o; o = o->nobj)
        cap += 2 * BUFSZ;
    b = (char *) alloc((unsigned) cap);
    b[0] = '\0';
    for (o = gi.invent; o; o = o->nobj) {
        char *q = tmp;

        nm = doname(o);
        for (; *nm && q < tmp + BUFSZ - 3; nm++) {
            if (*nm == '"' || *nm == '\\')
                *q++ = '\\';
            *q++ = ((uchar) *nm < 32 || (uchar) *nm > 126) ? '?' : *nm;
        }
        *q = '\0';
        len += (size_t) sprintf(b + len,
                       "%s{\"l\":\"%s%c\",\"n\":\"%s\",\"c\":%d,\"w\":%d,\"k\":%d,"
                       "\"b\":%d,\"m\":\"%s\"}",
                       len ? "," : "",
                       (o->invlet == '"' || o->invlet == '\\') ? "\\" : "",
                       o->invlet ? o->invlet : '?', tmp, (int) o->oclass,
                       o->owornmask ? 1 : 0, objects[o->otyp].oc_color,
                       (!o->bknown || o->oclass == COIN_CLASS) ? 0
                       : o->blessed ? 2 : o->cursed ? 3 : 1,
                       o->dknown ? typname(o->otyp) : "");
    }
    if (!lastinv || strcmp(b, lastinv)) {
        printf("{\"t\":\"inv\",\"i\":[%s]}\n", b);
        if (lastinv)
            free((genericptr_t) lastinv);
        lastinv = b;
    } else
        free((genericptr_t) b);
}

/* where the visible peaceful monsters are; ';' tells the player the same */
static void
send_peace(void)
{
    static char last[BUFLINE];
    char b[BUFLINE];
    struct monst *m;
    int g, n = 0;

    b[0] = '\0';
    if (!Hallucination && !u.uswallow)
        for (m = fmon; m && n < BUFLINE - 24; m = m->nmon) {
            if (DEADMONSTER(m) || !m->mpeaceful || m->mtame || !canspotmon(m))
                continue;
            g = glyph_at(m->mx, m->my); /* a mimic may pass for an object */
            if (glyph_is_monster(g) && glyph_to_mon(g) == monsndx(m->data))
                n += sprintf(b + n, "%s\"%d,%d\"", n ? "," : "", m->mx, m->my);
        }
    if (strcmp(b, last)) {
        Strcpy(last, b);
        printf("{\"t\":\"peace\",\"a\":[%s]}\n", b);
    }
}

/* the same number for the whole game, also after a restore (ubirthday can
 * shift with daylight saving time): the hero's name and this game's
 * shuffled object descriptions; it says nothing about either */
static long
game_id(void)
{
    static long id = 0L;
    unsigned long h = 5381UL;
    const char *p;
    int i;

    if (!id) {
        for (p = svp.plname; *p; p++)
            h = (h * 33UL + (uchar) *p) & 0x7fffffffUL;
        for (i = 0; i < NUM_OBJECTS; i++)
            h = (h * 33UL + (unsigned) objects[i].oc_descr_idx) & 0x7fffffffUL;
        id = (long) h + 1L;
        if (id <= 0L)
            id = 1L;
    }
    return id;
}

/* can this corpse be eaten: 0 = yes, 1 = risky, 2 = no; the limits are
   those of eatcorpse() for the worst roll */
static int
corpse_risk(struct obj *o, const char **why)
{
    int mnum = o->corpsenm;
    struct permonst *ptr = &mons[mnum];
    long rot = 0L;

    if (mnum != PM_LIZARD && mnum != PM_LICHEN && !is_rider(ptr)
        && mnum != PM_ACID_BLOB) {
        rot = (svm.moves - peek_at_iced_corpse_age(o)) / 10L;
        if (o->bknown)
            rot += o->cursed ? 2L : o->blessed ? -2L : 0L;
        if (obj_has_timer(o, ZOMBIFY_MON))
            rot += 5L;
    }
    if (is_rider(ptr))
        return (*why = "Eating it kills you."), 2;
    if (flesh_petrifies(ptr) && !Stone_resistance
        && !poly_when_stoned(gy.youmonst.data))
        return (*why = "Eating it turns you to stone."), 2;
    if (mnum == PM_GREEN_SLIME && !Unchanging
        && !slimeproof(gy.youmonst.data))
        return (*why = "Eating it turns you into slime."), 2;
    if (rot > 5L && !Sick_resistance)
        return (*why = "Too old. It can give you deadly food poisoning."), 2;
    if (!(Role_if(PM_CAVE_DWELLER) || Race_if(PM_ORC))) {
        if (your_race(ptr))
            return (*why = "Your own kind. Eating it is cannibalism."), 2;
        if (mnum == PM_LITTLE_DOG || mnum == PM_DOG || mnum == PM_LARGE_DOG
            || mnum == PM_KITTEN || mnum == PM_HOUSECAT
            || mnum == PM_LARGE_CAT)
            return (*why = "Eating dogs and cats angers monsters for good."),
                   2;
    }
    if (is_were(ptr) && !Protection_from_shape_changers)
        return (*why = "Eating it makes you a werecreature."), 2;
    if (poisonous(ptr) && !Poison_resistance)
        return (*why = "Poisonous. It costs strength and health."), 1;
    if (acidic(ptr) && !Acid_resistance)
        return (*why = "Acidic. It costs up to 15 health."), 1;
    if (mnum == PM_BAT || mnum == PM_GIANT_BAT || mnum == PM_VAMPIRE_BAT)
        return (*why = "Eating it stuns you for a while."), 1;
    if (dmgtype(ptr, AD_HALU) || mnum == PM_VIOLET_FUNGUS)
        return (*why = "Eating it makes you hallucinate."), 1;
    if (ptr->mlet == S_MIMIC)
        return (*why = "Eating it leaves you helpless for a while."), 1;
    if (rot > 3L)
        return (*why = "Getting old. It may make you ill."), 1;
    return (*why = "Fresh enough to eat."), 0;
}

/* corpses in the pack and on the hero's square */
static void
send_corpses(void)
{
    static char last[BUFLINE];
    char b[BUFLINE], one[BUFSZ];
    struct obj *o;
    const char *why;
    int pass, n = 0, risk;
    size_t len = 0;

    b[0] = '\0';
    for (pass = 0; pass < 2; pass++)
        for (o = pass ? svl.level.objects[u.ux][u.uy] : gi.invent; o;
             o = pass ? o->nexthere : o->nobj) {
            if (o->otyp != CORPSE || !ismnum(o->corpsenm) || Hallucination
                || (pass && Blind && !o->dknown))
                continue;
            risk = corpse_risk(o, &why);
            Sprintf(one, "%s[\"%c\",\"%s\",%d,\"%s\"]", n ? "," : "",
                    pass ? '.' : letter(o->invlet) ? o->invlet : '?',
                    mons[o->corpsenm].pmnames[NEUTRAL], risk, why);
            if (len + strlen(one) + 1 >= sizeof b)
                break;
            Strcpy(b + len, one);
            len += strlen(one);
            n++;
        }
    if (!strcmp(b, last))
        return;
    Strcpy(last, b);
    printf("{\"t\":\"corpses\",\"v\":[%s]}\n", b);
}

/* the running score, counted like botl_score(), which is not compiled in,
   and the nutrition; the page shows them only if the player asks for it */
static void
send_vitals(void)
{
    static long oldscore = -1L;
    static int oldfood = -99999, oldlevel = 0;
    static long oldexp = -1L;
    long deepest = (long) deepest_lev_reached(FALSE),
         gold = money_cnt(gi.invent) + hidden_gold(FALSE) - u.umoney0,
         score;

    if (gold < 0L)
        gold = 0L;
    score = nowrap_add(u.urexp,
                       gold + 50L * (deepest - 1L)
                           + ((deepest > 30L) ? 10000L
                              : (deepest > 20L) ? 1000L * (deepest - 20L)
                                : 0L));
    if (score == oldscore && u.uhunger == oldfood && u.ulevel == oldlevel
        && u.uexp == oldexp)
        return;
    oldlevel = u.ulevel;
    oldexp = u.uexp;
    oldscore = score;
    oldfood = u.uhunger;
    printf("{\"t\":\"vit\",\"score\":%ld,\"food\":%d,\"lvl\":%d,\"exp\":%ld,"
           "\"from\":%ld,\"next\":%ld}\n",
           score, oldfood, oldlevel, oldexp, newuexp(u.ulevel - 1),
           (u.ulevel < MAXULEV) ? newuexp(u.ulevel) : 0L);
}

static void
sync_state(void)
{
    if (program_state.in_moveloop && !program_state.gameover) {
        printf("{\"t\":\"hero\",\"x\":%d,\"y\":%d,\"theme\":\"%s\","
               "\"depth\":%d,\"lvl\":%d,\"born\":%ld,\"tut\":%d}\n",
               u.ux, u.uy, theme(), depth(&u.uz), ledger_no(&u.uz),
               game_id(), In_tutorial(&u.uz) ? 1 : 0);
        send_vitals();
        send_corpses();
        send_peace();
        send_vis();
        send_inv();
        send_opt();
    }
    printf("{\"t\":\"cur\",\"x\":%d,\"y\":%d}\n", curx, cury);
}

/* ---- sound: the page plays it, the engine only names it ---- */
#define SEFFECTS_AUTOMAP
static const struct {
    int id;
    const char *name;
} sfx[] = {
#include "seffects.h"
};
#undef SEFFECTS_AUTOMAP

static void
w3_achievement(schar ach, schar what, int32_t arg)
{
    printf("{\"t\":\"ach\",\"a\":%d,\"w\":%d,\"v\":%d}\n", ach, what,
           (int) arg);
}

static void
w3_soundeffect(char *desc UNUSED, int32_t id, int32_t vol)
{
    int i;

    for (i = 0; i < SIZE(sfx); i++)
        if (sfx[i].id == id) {
            printf("{\"t\":\"snd\",\"s\":\"%s\",\"v\":%d}\n", sfx[i].name,
                   (int) vol);
            break;
        }
}

static void
w3_playnotes(int32_t instr, const char *notes, int32_t vol)
{
    printf("{\"t\":\"notes\",\"i\":%d,\"v\":%d,\"s\":", (int) instr, (int) vol);
    js(notes);
    puts("}");
}

struct sound_procs web3dsound_procs = {
    SOUNDID(web3d),
    SOUND_TRIGGER_HEROMUSIC | SOUND_TRIGGER_ACHIEVEMENTS
        | SOUND_TRIGGER_SOUNDEFFECTS,
    0, 0, w3_achievement, w3_soundeffect, w3_playnotes, 0, 0, 0
};

/* ---- window procs ---- */
static void
w3_init_nhwindows(int *argcp UNUSED, char **argv UNUSED)
{
    int i;

    setvbuf(stdout, (char *) 0, _IOFBF, 1 << 16);
    iflags.window_inited = TRUE;
    gc.chosen_soundlib = soundlib_web3d;
    printf("{\"t\":\"init\",\"ext\":[");
    for (i = 0; extcmdlist[i].ef_txt; i++) {
        if (extcmdlist[i].flags & (INTERNALCMD | WIZMODECMD | CMD_NOT_AVAILABLE))
            continue;
        printf("%s[", i ? "," : "");
        js(extcmdlist[i].ef_txt);
        putchar(',');
        js(extcmdlist[i].ef_desc);
        putchar(']');
    }
    /* level, speed, armor class and attacks of every kind of monster */
    printf("],\"mons\":[");
    for (i = 0; i < NUMMONS; i++) {
        int k, n = 0;

        printf("%s[%d,%d,%d,%d,[", i ? "," : "", mons[i].mlevel,
               mons[i].mmove, mons[i].ac, touch_petrifies(&mons[i]) ? 1 : 0);
        for (k = 0; k < NATTK; k++) {
            const struct attack *t = &mons[i].mattk[k];

            if (t->aatyp || t->adtyp || t->damn || t->damd)
                printf("%s%d,%d,%d,%d", n++ ? "," : "", (int) t->aatyp,
                       (int) t->adtyp, (int) t->damn, (int) t->damd);
        }
        printf("]]");
    }
    puts("]}");
    fflush(stdout);
}

static void
w3_player_selection(void)
{
    if (!genl_player_setup(0)) {
        clearlocks();
        exit_nhwindows((char *) 0);
        nh_terminate(EXIT_SUCCESS);
    }
}

static void w3_getlin(const char *, char *);

static void
w3_askname(void)
{
    char buf[BUFSZ];
    int tries = 0;

    do {
        w3_getlin("Who are you?", buf);
    } while ((!*buf || *buf == '\033') && ++tries < 5);
    if (!*buf || *buf == '\033')
        Strcpy(buf, "Adventurer");
    (void) strncpy(svp.plname, buf, PL_NSIZ - 1);
    svp.plname[PL_NSIZ - 1] = '\0';
}

static void
w3_void(void)
{
}

static void
w3_exit_nhwindows(const char *s)
{
    simple("exit", s);
    fflush(stdout);
    iflags.window_inited = FALSE;
}

static void
w3_suspend(const char *s UNUSED)
{
}

static void
freeitems(struct w3win *w)
{
    struct w3item *i, *n;

    for (i = w->head; i; i = n) {
        n = i->next;
        free((genericptr_t) i->str);
        free((genericptr_t) i);
    }
    w->head = w->tail = 0;
    if (w->prompt)
        free((genericptr_t) w->prompt);
    w->prompt = 0;
    w->menu = FALSE;
}

static struct w3item *
additem(struct w3win *w, const char *s)
{
    struct w3item *i = (struct w3item *) alloc(sizeof *i);

    (void) memset((genericptr_t) i, 0, sizeof *i);
    i->str = dupstr(s ? s : "");
    i->glyph = NO_GLYPH;
    if (w->tail)
        w->tail->next = i;
    else
        w->head = i;
    w->tail = i;
    return i;
}

#define WOK(w) ((w) >= 0 && (w) < MAXWIN && wins3[w].type)

static winid
w3_create(int type)
{
    winid i;

    for (i = 1; i < MAXWIN; i++)
        if (!wins3[i].type) {
            wins3[i].type = type;
            return i;
        }
    panic("web3d: out of windows");
    /*NOTREACHED*/
    return WIN_ERR;
}

static void
w3_clear(winid w)
{
    if (!WOK(w))
        return;
    if (wins3[w].type == NHW_MAP) {
        puts("{\"t\":\"clear\"}");
        lastvis[0] = '\0';
    }
    freeitems(&wins3[w]);
}

static void
textreq(struct w3win *w)
{
    struct w3item *i;
    int id = begin_req("text");

    printf(",\"lines\":[");
    for (i = w->head; i; i = i->next) {
        js(i->str);
        if (i->next)
            putchar(',');
    }
    puts("]}");
    (void) answer(id);
}

static void
w3_display(winid w, boolean blocking)
{
    if (!WOK(w))
        return;
    switch (wins3[w].type) {
    case NHW_MENU:
    case NHW_TEXT:
        if (wins3[w].head)
            textreq(&wins3[w]);
        break;
    case NHW_MAP:
        if (blocking) {
            int id;

            sync_state();
            id = begin_req("more");
            puts("}");
            (void) answer(id);
        } else
            fflush(stdout);
        break;
    default:
        fflush(stdout);
        break;
    }
}

static void
w3_destroy(winid w)
{
    if (WOK(w)) {
        freeitems(&wins3[w]);
        wins3[w].type = 0;
    }
}

static void
w3_curs(winid w, int x, int y)
{
    if (WOK(w) && wins3[w].type == NHW_MAP)
        curx = x, cury = y;
}

static void
w3_putstr(winid w, int attr, const char *s)
{
    if (!WOK(w) || wins3[w].type == NHW_MESSAGE) {
        printf("{\"t\":\"msg\",\"a\":%d,\"s\":", attr);
        js(s);
        puts("}");
    } else if (wins3[w].type == NHW_MENU || wins3[w].type == NHW_TEXT)
        additem(&wins3[w], s)->attr = attr;
}

static void
w3_display_file(const char *name, boolean complain)
{
    dlb *f = dlb_fopen(name, "r");
    char buf[BUFSZ];
    winid w;

    if (!f) {
        if (complain)
            pline("Cannot open \"%s\".", name);
        return;
    }
    w = w3_create(NHW_TEXT);
    while (dlb_fgets(buf, BUFSZ, f)) {
        (void) strip_newline(buf);
        (void) tabexpand(buf);
        additem(&wins3[w], buf);
    }
    (void) dlb_fclose(f);
    w3_display(w, TRUE);
    w3_destroy(w);
}

static void
w3_start_menu(winid w, unsigned long behavior UNUSED)
{
    if (WOK(w)) {
        freeitems(&wins3[w]);
        wins3[w].menu = TRUE;
    }
}

static void
w3_add_menu(winid w, const glyph_info *g, const ANY_P *id, char ch, char gch,
            int attr, int clr, const char *str, unsigned int itemflags)
{
    struct w3item *i;

    if (!WOK(w))
        return;
    i = additem(&wins3[w], str);
    i->id = *id;
    i->ch = ch;
    i->gch = gch;
    i->attr = attr;
    i->clr = clr;
    i->flags = itemflags;
    if (g)
        i->glyph = g->glyph;
}

static void
w3_end_menu(winid w, const char *prompt)
{
    if (WOK(w) && prompt)
        wins3[w].prompt = dupstr(prompt);
}

/* "v": send the text of #overview, with level numbers, instead of a menu */
static boolean overview = FALSE;

static int
send_overview(struct w3win *w)
{
    struct w3item *i;

    printf("{\"t\":\"levels\",\"items\":[");
    for (i = w->head; i; i = i->next) {
        printf("{\"s\":");
        js(i->str);
        /* a level: ledger number + 1; a dungeon: heading; the rest: details */
        printf(",\"lvl\":%d,\"a\":%d}%s", i->id.a_int - 1, i->attr,
               i->next ? "," : "");
    }
    puts("]}");
    return 0;
}

static int
w3_select_menu(winid w, int how, MENU_ITEM_P **list)
{
    struct w3item *i;
    char c[2], *a;
    int id, n = 0, idx, k, cap = 0;

    *list = (MENU_ITEM_P *) 0;
    if (!WOK(w))
        return -1;
    if (overview)
        return send_overview(&wins3[w]);
    c[1] = '\0';
    id = begin_req("menu");
    printf(",\"how\":%d,\"prompt\":", how);
    js(wins3[w].prompt);
    printf(",\"items\":[");
    for (i = wins3[w].head; i; i = i->next, cap++) {
        printf("{\"s\":");
        js(i->str);
        c[0] = i->ch;
        printf(",\"ch\":");
        js(c);
        c[0] = i->gch;
        printf(",\"g\":");
        js(c);
        printf(",\"sel\":%d,\"on\":%d,\"a\":%d,\"c\":%d", i->id.a_void != 0,
               !!(i->flags & MENU_ITEMFLAGS_SELECTED), i->attr, i->clr);
        if (i->glyph != NO_GLYPH && glyph_is_object(i->glyph)) {
            int otyp = glyph_to_obj(i->glyph);

            if (otyp >= 0 && otyp < NUM_OBJECTS) {
                printf(",\"o\":[%d,%d,", (int) objects[otyp].oc_class,
                       objects[otyp].oc_color);
                js(typname(otyp));
                putchar(']');
            }
        }
        printf("}%s", i->next ? "," : "");
    }
    puts("]}");
    a = answer(id);
    if (!a || *a != 'm') /* "m idx:count ..." or "x" */
        return -1;
    if (how == PICK_NONE || !cap)
        return 0;
    *list = (MENU_ITEM_P *) alloc((unsigned) cap * sizeof (MENU_ITEM_P));
    for (a = strtok(a + 1, " "); a && n < cap; a = strtok((char *) 0, " ")) {
        long cnt = -1L;
        char *p = strchr(a, ':');

        if (p)
            cnt = atol(p + 1);
        idx = atoi(a);
        for (k = 0, i = wins3[w].head; i && k < idx; k++)
            i = i->next;
        if (idx < 0 || !i || !i->id.a_void)
            continue;
        (*list)[n].item = i->id;
        (*list)[n].count = cnt;
        (*list)[n].itemflags = 0;
        n++;
        if (how == PICK_ONE)
            break;
    }
    if (!n) {
        free((genericptr_t) *list);
        *list = (MENU_ITEM_P *) 0;
    }
    return n;
}

static void
w3_cliparound(int x UNUSED, int y UNUSED)
{
}

/* kinds: m monster, p pet, o object, b body, s statue, c cmap, i invisible,
 * w warning, z swallow, n nothing/unexplored */
static void
w3_print_glyph(winid w UNUSED, coordxy x, coordxy y, const glyph_info *g,
               const glyph_info *bk UNUSED)
{
    int glyph = g->glyph, id = 0;
    char k = 'n';
    const char *nm = "";

    if (glyph_is_monster(glyph)) {
        k = glyph_is_pet(glyph) ? 'p' : 'm';
        id = glyph_to_mon(glyph);
        /* what the game itself calls it: "dwarf lord", not "dwarf leader" */
        nm = pmname(&mons[id], (g->gm.glyphflags & MG_FEMALE) ? FEMALE
                               : (g->gm.glyphflags & MG_MALE) ? MALE
                                 : NEUTRAL);
    } else if (glyph_is_statue(glyph)) {
        k = 's';
        id = glyph_to_statue_corpsenm(glyph);
        nm = mons[id].pmnames[NEUTRAL];
    } else if (glyph_is_body(glyph)) {
        k = 'b';
        id = glyph_to_body_corpsenm(glyph);
        nm = mons[id].pmnames[NEUTRAL];
    } else if (glyph_is_object(glyph)) {
        k = 'o';
        id = glyph_to_obj(glyph);
        if (id >= 0 && id < NUM_OBJECTS) {
            nm = typname(id);
            id = objects[id].oc_class;
        }
    } else if (glyph_is_invisible(glyph)) {
        k = 'i';
    } else if (glyph_is_warning(glyph)) {
        k = 'w';
        id = glyph_to_warning(glyph);
    } else if (glyph_is_swallow(glyph)) {
        k = 'z';
        id = cmap_of(g);
    } else if (!glyph_is_unexplored(glyph) && !glyph_is_nothing(glyph)) {
        id = cmap_of(g);
        k = (id >= 0) ? 'c' : 'n';
        if (id >= 0)
            nm = defsyms[id].explanation;
        /* beams have no explanation; frost and lightning share a color */
        if (glyph_is_cmap_zap(glyph)) {
            static const char *const rays[NUM_ZAP] = {
                "magic", "fire", "frost", "sleep",
                "death", "lightning", "gas", "acid"
            };
            nm = rays[(glyph - GLYPH_ZAP_OFF) >> 2];
        }
    }
    printf("{\"t\":\"g\",\"x\":%d,\"y\":%d,\"k\":\"%c\",\"i\":%d,\"ch\":%d,"
           "\"c\":%d,\"f\":%u,\"u\":%d,\"n\":",
           x, y, k, id,
           /* the class letter picks the 3D model, so ignore symset changes */
           (k == 'm' || k == 'p' || k == 's' || k == 'b')
               ? def_monsyms[(int) mons[id].mlet].sym : g->ttychar,
           g->gm.sym.color, g->gm.glyphflags,
           (k == 'c') ? id : (k == 'n' || k == 'z') ? -1 : terrain_at(x, y));
    js(nm);
    puts("}");
}

static void
w3_raw_print(const char *s)
{
    simple("raw", s);
    fflush(stdout);
}

/* why hitting the creature shown at x,y with what is in hand may be fatal;
   only what the player sees and the hero could know: the displayed kind */
static const char *
risky_melee(coordxy x, coordxy y)
{
    int glyph, mnum, hp = Upolyd ? u.mh : u.uhp;
    struct permonst *ptr;
    struct monst *mtmp;

    if (!isok(x, y) || Hallucination || u.uswallow)
        return 0;
    glyph = glyph_at(x, y);
    if (!glyph_is_monster(glyph) || glyph_is_pet(glyph))
        return 0;
    if ((mtmp = m_at(x, y)) == 0 || mtmp->mtame || mtmp->mpeaceful)
        return 0;
    mnum = glyph_to_mon(glyph);
    ptr = &mons[mnum];
    if (touch_petrifies(ptr) && !uwep && !Stone_resistance
        && (!uarmg || (martial_bonus() && !uarmf)))
        return "Touching it turns you to stone. Wield a weapon or wear gloves.";
    if (mnum == PM_FLOATING_EYE && !Blind && !Free_action && !Reflecting)
        return "Hitting it up close can paralyze you for a very long time. "
               "Throw or fire something from a distance.";
    if (mnum == PM_GELATINOUS_CUBE && !Free_action)
        return "Hitting it up close can paralyze you.";
    if (hp <= 30) {
        if ((mnum == PM_BROWN_MOLD || mnum == PM_BLUE_JELLY)
            && !Cold_resistance)
            return "Hitting it up close can freeze you to death. "
                   "It never moves, so you can walk around it.";
        if (mnum == PM_GREEN_MOLD && !Acid_resistance)
            return "Hitting it up close can burn you with acid. "
                   "It never moves, so you can walk around it.";
        if (mnum == PM_RED_MOLD && !Fire_resistance)
            return "Hitting it up close can burn you. "
                   "It never moves, so you can walk around it.";
    }
    return 0;
}

static char w3_yn(const char *, const char *, char);
/* text under a question that the page may answer itself: see "help" */
static const char *yn_help = 0;

/* ask before a step or a click that would hit such a creature;
   the page says yes by itself if the player turned the warnings off */
static boolean
melee_ok(coordxy x, coordxy y)
{
    static unsigned agreed = 0;
    const char *why = risky_melee(x, y);
    struct monst *mtmp;
    char q[BUFSZ], c;

    if (!why || (mtmp = m_at(x, y)) == 0 || mtmp->m_id == agreed)
        return TRUE;
    Sprintf(q, "Really attack the %s?",
            pmname(&mons[glyph_to_mon(glyph_at(x, y))], NEUTRAL));
    yn_help = why;
    c = w3_yn(q, "yn", 'n');
    yn_help = 0;
    if (c == 'y')
        agreed = mtmp->m_id;
    return c == 'y';
}

static int
w3_poskey(coordxy *x, coordxy *y, int *mod)
{
    int id, a, b, c;
    char *p;
    boolean cmd;

    sync_state();
    cmd = (program_state.input_state == commandInp);
#if defined(__EMSCRIPTEN__) && defined(INSURANCE)
    {
        /* a tab can vanish without notice: checkpoint after every turn;
           not in the tutorial: what it puts aside for the hero (inventory,
           attributes) is not part of a save file */
        static long chkmoves = -1L;

        if (program_state.input_state == commandInp && svm.moves != chkmoves
            && !program_state.gameover && !In_tutorial(&u.uz)) {
            chkmoves = svm.moves;
            save_currentstate();
        }
    }
#endif
    for (;;) {
        id = begin_req("key");
        printf(",\"cmd\":%d,\"pos\":%d",
               (program_state.input_state == commandInp) ? 1 : 0,
               (program_state.input_state == getposInp) ? 1 : 0);
        if (program_state.input_state == getposInp) {
            /* squares in reach of a polearm, a jump and so on */
            const char *sep = "";

            printf(",\"ok\":[");
            for (a = 1; a < COLNO; a++)
                for (b = 0; b < ROWNO; b++)
                    if (mapxy_valid((coordxy) a, (coordxy) b)) {
                        printf("%s%d,%d", sep, a, b);
                        sep = ",";
                    }
            putchar(']');
        }
        puts("}");
        if ((p = answer(id)) == 0)
            return '\033';
        /* neither of these is a key: they take no time */
        if (*p == 'o') {
            set_opt(p);
            send_opt();
        } else if (*p == 'v') {
            if (program_state.input_state == commandInp) {
                overview = TRUE;
                show_overview(-1, 0);
                overview = FALSE;
            }
        } else
            break;
    }
    if (*p == 'c' && x && sscanf(p + 1, "%d %d %d", &a, &b, &c) == 3
        && isok(a, b)) {
        if (cmd && c != 2 && distu(a, b) <= 2
            && !melee_ok((coordxy) a, (coordxy) b))
            return '\033';
        *x = (coordxy) a;
        *y = (coordxy) b;
        *mod = (c == 2) ? CLICK_2 : CLICK_1;
        return 0;
    }
    if (*p == 'k' && (a = atoi(p + 1)) > 0 && a < 256) {
        if (cmd) {
            schar dx = u.dx, dy = u.dy, dz = u.dz;
            coordxy tx, ty;
            boolean step = movecmd((char) a, MV_WALK) && !u.dz;

            tx = u.ux + u.dx, ty = u.uy + u.dy;
            u.dx = dx, u.dy = dy, u.dz = dz;
            if (step && !melee_ok(tx, ty))
                return '\033';
        }
        return a;
    }
    return '\033';
}

static int
w3_nhgetch(void)
{
    return w3_poskey((coordxy *) 0, (coordxy *) 0, (int *) 0);
}

static void
w3_nhbell(void)
{
    puts("{\"t\":\"bell\"}");
}

static int
w3_doprev(void)
{
    puts("{\"t\":\"prevmsg\"}");
    return 0;
}

static char
w3_yn(const char *q, const char *resp, char def)
{
    char *p, d[2], esc;
    int id, ch;

    d[0] = def;
    d[1] = '\0';
    sync_state();
    id = begin_req("yn");
    printf(",\"q\":");
    js(q);
    if (resp) {
        printf(",\"r\":");
        js(resp);
    }
    printf(",\"d\":");
    js(d);
    if (yn_help) {
        printf(",\"help\":");
        js(yn_help);
    }
    puts("}");
    esc = !resp ? '\033'
          : strchr(resp, 'q') ? 'q' : strchr(resp, 'n') ? 'n' : def;
    if ((p = answer(id)) == 0)
        return esc;
    ch = atoi(p); /* "<charcode> [count]" */
    if (ch <= 0 || ch > 255 || ch == '\033')
        return esc;
    if (!resp)
        return (char) ch;
    if (ch == '#' && strchr(resp, '#')) {
        yn_number = (p = strchr(p, ' ')) != 0 ? atol(p + 1) : 0L;
        return '#';
    }
    return strchr(resp, ch) ? (char) ch : def;
}

static void
w3_getlin(const char *q, char *buf)
{
    char *p;
    int id;

    sync_state();
    id = begin_req("line");
    printf(",\"q\":");
    js(q);
    puts("}");
    p = answer(id);
    if (!p || *p != 't') {
        Strcpy(buf, "\033");
        return;
    }
    (void) strncpy(buf, p + 1, BUFSZ - 1);
    buf[BUFSZ - 1] = '\0';
}

static int
w3_ext_cmd(void)
{
    char *p;
    int i, id = begin_req("ext");

    puts("}");
    if ((p = answer(id)) == 0 || *p != 't' || !p[1])
        return -1;
    for (i = 0; extcmdlist[i].ef_txt; i++)
        if (!strcmpi(p + 1, extcmdlist[i].ef_txt))
            return i;
    pline("%s: unknown extended command.", p + 1);
    return -1;
}

static void
w3_number_pad(int n UNUSED)
{
    /* the page always sends hjklyubn, for the arrow keys, the number pad and
       the buttons; any other layout would turn steps into commands */
    if (!iflags.num_pad && !iflags.num_pad_mode)
        return;
    iflags.num_pad = FALSE;
    iflags.num_pad_mode = 0;
    reset_commands(FALSE);
    if (iflags.window_inited)
        pline("number_pad stays off: the arrow keys and the number pad work without it.");
}

static void
w3_delay(void)
{
    puts("{\"t\":\"delay\"}");
    fflush(stdout);
#ifdef __EMSCRIPTEN__
    emscripten_sleep(45);
#else
    msleep(45);
#endif
}

/* the page draws its own ending; the summary and the scores follow as text */
static void
w3_outrip(winid w UNUSED, int how, time_t when UNUSED)
{
    char buf[BUFSZ];

    formatkiller(buf, sizeof buf, how, TRUE);
    simple("dead", buf);
}

static void
w3_pref(const char *s UNUSED)
{
}

static void
w3_status_init(void)
{
}

static void
w3_status_enable(int idx, const char *nm UNUSED, const char *fmt UNUSED,
                 boolean on)
{
    if (idx >= 0 && idx < MAXBLSTATS) {
        stenabled[idx] = on;
        if (!on)
            stvals[idx][0] = '\0';
    }
}

static void
w3_status_update(int idx, genericptr_t ptr, int chg UNUSED, int pct UNUSED,
                 int color UNUSED, unsigned long *masks UNUSED)
{
    int i, first = 1;

    if (idx == BL_CONDITION) {
        stcond = ptr ? *(long *) ptr : 0L;
    } else if (idx >= 0 && idx < MAXBLSTATS) {
        if (idx == BL_GOLD)
            (void) decode_mixed(stvals[idx], ptr ? (char *) ptr : "");
        else
            Strcpy(stvals[idx], ptr ? (char *) ptr : "");
    } else if (idx == BL_FLUSH || idx == BL_RESET) {
        printf("{\"t\":\"st\",\"v\":[");
        for (i = 0; i < MAXBLSTATS; i++) {
            js(stenabled[i] ? stvals[i] : "");
            if (i < MAXBLSTATS - 1)
                putchar(',');
        }
        printf("],\"cond\":[");
        for (i = 0; i < CONDITION_COUNT; i++)
            if (stcond & conditions[i].mask) {
                if (!first)
                    putchar(',');
                first = 0;
                js(conditions[i].text[0]);
            }
        puts("]}");
    }
}

static boolean
w3_can_suspend(void)
{
    return FALSE;
}

static void
w3_update_inventory(int arg UNUSED)
{
}

static win_request_info *
w3_ctrl(winid w UNUSED, int request UNUSED, win_request_info *wri UNUSED)
{
    return (win_request_info *) 0;
}

struct window_procs web3d_procs = {
    "web3d", wp_shim,
    (WC_COLOR | WC_HILITE_PET | WC_MOUSE_SUPPORT | WC_PLAYER_SELECTION),
    (WC2_FLUSH_STATUS | WC2_RESET_STATUS | WC2_HILITE_STATUS
     | WC2_SUPPRESS_HIST),
    { 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1 },
    w3_init_nhwindows, w3_player_selection, w3_askname, w3_void,
    w3_exit_nhwindows, w3_suspend, w3_void, w3_create, w3_clear, w3_display,
    w3_destroy, w3_curs, w3_putstr, genl_putmixed, w3_display_file,
    w3_start_menu, w3_add_menu, w3_end_menu, w3_select_menu,
    genl_message_menu, w3_void, w3_void,
#ifdef CLIPPING
    w3_cliparound,
#endif
#ifdef POSITIONBAR
    0,
#endif
    w3_print_glyph, w3_raw_print, w3_raw_print, w3_nhgetch, w3_poskey,
    w3_nhbell, w3_doprev, w3_yn, w3_getlin, w3_ext_cmd, w3_number_pad,
    w3_delay,
#ifdef CHANGE_COLOR
    0, 0,
#endif
    w3_outrip, w3_pref, genl_getmsghistory, genl_putmsghistory,
    w3_status_init, w3_void, w3_status_enable, w3_status_update,
    w3_can_suspend, w3_update_inventory, w3_ctrl,
};
