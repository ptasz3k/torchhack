/*
 * Krótkie opisy przedmiotów. Nazwa przychodzi z silnika w takiej postaci, w jakiej zna ją bohater,
 * więc nierozpoznany przedmiot ("purple potion") trafia zawsze na opis ogólny.
 */
import { G } from './state.js';
import type { InvItem } from './types.js';

type Table = Record<string, string>;
const POTIONS: Table = {
  'gain ability': 'Raises one of your attributes.',
  'restore ability': 'Restores lost attributes.',
  confusion: 'Confuses whoever drinks it.',
  blindness: 'Blinds whoever drinks it.',
  paralysis: 'Whoever drinks it cannot move for a while.',
  speed: 'Makes you very fast for a while.',
  levitation: 'You float above the floor for a while and cannot reach it.',
  hallucination: 'You see things that are not there.',
  invisibility: 'Makes you invisible.',
  'see invisible': 'Lets you see invisible things.',
  healing: 'Heals some health.',
  'extra healing': 'Heals a lot of health.',
  'full healing': 'Heals all your health.',
  'gain level': 'Raises your experience level.',
  enlightenment: 'Tells you about yourself.',
  'monster detection': 'Shows the monsters on this level.',
  'object detection': 'Shows the objects on this level.',
  'gain energy': 'Restores magical power.',
  sleeping: 'Puts whoever drinks it to sleep.',
  polymorph: 'Turns you into another creature.',
  booze: 'Alcohol. Confuses you.',
  sickness: 'Poisonous juice.',
  'fruit juice': 'Harmless and a little nourishing.',
  acid: 'Burns whoever drinks it.',
  oil: 'Can be lit and thrown, or used to fill a lamp.',
  water: 'Plain, holy or unholy water. Things can be dipped into it.',
};
const SCROLLS: Table = {
  'enchant armor': 'Improves a piece of armor you wear.',
  'destroy armor': 'Destroys a piece of armor you wear.',
  'confuse monster': 'Your next hit confuses a monster.',
  'scare monster': 'Frightens monsters.',
  'remove curse': 'Lifts curses from things you wear or wield.',
  'enchant weapon': 'Improves the weapon you wield.',
  'create monster': 'Creates a monster next to you.',
  taming: 'Makes adjacent monsters friendly.',
  genocide: 'Wipes out a kind of monster you name.',
  light: 'Lights up the area.',
  teleportation: 'Moves you to another place on the level.',
  'gold detection': 'Shows the gold on this level.',
  'food detection': 'Shows the food on this level.',
  identify: 'Tells you what an item is.',
  'magic mapping': 'Maps the level.',
  amnesia: 'Makes you forget things.',
  fire: 'Bursts into flames.',
  earth: 'Drops boulders around you.',
  punishment: 'Chains you to a heavy iron ball.',
  charging: 'Recharges a wand or tool.',
  'stinking cloud': 'Makes a poisonous cloud where you choose.',
  mail: 'A letter.',
  'blank paper': 'Nothing is written on it.',
};
const RINGS: Table = {
  adornment: 'Changes your charisma.',
  'gain strength': 'Changes your strength.',
  'gain constitution': 'Changes your constitution.',
  'increase accuracy': 'Changes your chance to hit.',
  'increase damage': 'Changes the damage you do.',
  protection: 'Changes your armor class.',
  regeneration: 'You heal faster but get hungry faster.',
  searching: 'You search all the time.',
  stealth: 'You move silently.',
  'sustain ability': 'Your attributes do not change.',
  levitation: 'You float while wearing it.',
  hunger: 'Makes you hungry faster.',
  'aggravate monster': 'Wakes up and draws monsters.',
  conflict: 'Makes creatures around you fight each other.',
  warning: 'Warns you of monsters nearby.',
  'poison resistance': 'Protects from poison.',
  'fire resistance': 'Protects from fire.',
  'cold resistance': 'Protects from cold.',
  'shock resistance': 'Protects from electricity.',
  'free action': 'Protects from paralysis.',
  'slow digestion': 'You need much less food.',
  teleportation: 'Teleports you at random times.',
  'teleport control': 'You choose where you teleport to.',
  polymorph: 'Changes your shape at random times.',
  'polymorph control': 'You choose what you turn into.',
  invisibility: 'Makes you invisible while worn.',
  'see invisible': 'Lets you see invisible things.',
  'protection from shape changers': 'Shapeshifters keep their true form.',
};
const AMULETS: Table = {
  'amulet of ESP': 'Lets you sense minds.',
  'amulet of life saving': 'Saves you from death once.',
  'amulet of strangulation': 'Strangles whoever wears it.',
  'amulet of restful sleep': 'Makes you fall asleep.',
  'amulet versus poison': 'Protects from poison.',
  'amulet of change': 'Changes your gender.',
  'amulet of unchanging': 'Your shape cannot change.',
  'amulet of reflection': 'Reflects rays.',
  'amulet of magical breathing': 'You do not need to breathe.',
  'amulet of guarding': 'Improves your defence.',
  'amulet of flying': 'Lets you fly.',
};
const WANDS: Table = {
  light: 'Lights up the area.',
  'secret door detection': 'Finds hidden doors nearby.',
  enlightenment: 'Tells you about yourself.',
  'create monster': 'Creates a monster.',
  wishing: 'Grants a wish.',
  nothing: 'Does nothing.',
  stasis: 'Stops teleportation on this level for a while.',
  striking: 'Hits with force.',
  'make invisible': 'Makes the target invisible.',
  'slow monster': 'Slows the target.',
  'speed monster': 'Speeds up the target.',
  'undead turning': 'Harms the undead and revives corpses.',
  polymorph: 'Turns the target into something else.',
  cancellation: 'Removes magic from the target.',
  teleportation: 'Teleports the target away.',
  opening: 'Opens locks.',
  locking: 'Locks doors and boxes.',
  probing: 'Shows what a monster carries.',
  digging: 'Digs through rock, walls and floors.',
  'magic missile': 'Shoots a ray of magic missiles.',
  fire: 'Shoots a ray of fire.',
  cold: 'Shoots a ray of cold.',
  sleep: 'Shoots a ray that puts monsters to sleep.',
  death: 'Shoots a ray that kills.',
  lightning: 'Shoots a bolt of lightning.',
};
type Rule = [RegExp, string];
const TOOLS: Rule[] = [
  [/^(large box|chest)$/, 'A container. It may be locked. Stand on it and use #loot to open it.'],
  [/^ice box$/, 'A container that keeps food fresh. Stand on it and use #loot.'],
  [/^bag of holding$/, 'Things inside weigh less.'],
  [/^bag of tricks$/, 'Looks like a bag, but creatures come out of it.'],
  [/^oilskin sack$/, 'A container that keeps things dry.'],
  [/^(sack|bag)$/, 'A bag. Apply it to look inside.'],
  [/^(skeleton key|key|lock pick|credit card)$/, 'Opens locked doors and boxes.'],
  [/candle$/, 'Gives light. Apply it to light it.'],
  [/^magic lamp$/, 'A lamp that never burns out.'],
  [/^(brass lantern|oil lamp|lamp)$/, 'Gives light. Apply it to turn it on or off.'],
  [/^expensive camera$/, 'Its flash blinds monsters.'],
  [/^(mirror|looking glass)$/, 'Look at yourself or show it to a monster.'],
  [/^(crystal ball|glass orb)$/, 'You can look into it. That may be risky.'],
  [/^lenses$/, 'Glasses. They help you search.'],
  [/^(blindfold|towel)$/, 'Can cover your eyes. A towel also wipes your face and hands.'],
  [/^saddle$/, 'Put it on a tame animal to ride it.'],
  [/^leash$/, 'Keeps a pet next to you.'],
  [/^stethoscope$/, 'Shows the health of a creature.'],
  [/^tinning kit$/, 'Turns corpses into tins of food.'],
  [/^tin opener$/, 'Opens tins quickly.'],
  [/^can of grease$/, 'Makes things slippery.'],
  [/^figurine$/, 'A small statue of a creature.'],
  [/^magic marker$/, 'Writes scrolls and spellbooks.'],
  [/^(land mine|beartrap)$/, 'A trap you can set on the floor.'],
  [/^magic whistle$/, 'Calls your pets to you.'],
  [/^tin whistle$/, 'Makes a loud noise.'],
  [/^whistle$/, 'Blow it to find out what kind it is.'],
  [/^horn of plenty$/, 'Food and drink come out of it.'],
  [/^(frost|fire) horn$/, 'Blows a blast of frost or fire.'],
  [/^unicorn horn$/, 'Cures many ailments.'],
  [/^magic (flute|harp)$/, 'Its music has a magical effect.'],
  [/^drum of earthquake$/, 'Shakes the ground.'],
  [/^(tooled |wooden |leather )?(flute|horn|harp|drum)$|^bugle$/, 'A musical instrument. Apply it to play.'],
  [/bell$|^candelabrum|^Candelabrum|^Bell/, 'Apply it to use it.'],
  [/^pick-axe$/, 'Digs through rock and walls. Shopkeepers do not let you in with it.'],
  [/^grappling hook$/, 'Pulls things or yourself from a distance.'],
];
const FOOD: Rule[] = [
  [/corpse$/, 'A dead body. Eat it only when it is fresh.'],
  [/^(food ration|cram ration|K-ration|C-ration|lembas wafer)$/, 'A filling meal that does not spoil.'],
  [/^tripe ration$/, 'Dogs and cats love it. Most people do not.'],
  [/^tin$/, 'Food in a tin. Opening it takes time without a tool.'],
  [/^egg$/, 'May be fresh, rotten or about to hatch.'],
  [/^glob of/, 'Remains of a slimy monster.'],
  [/^fortune cookie$/, 'A snack with a message inside.'],
  [/^cream pie$/, 'Eat it or throw it in a face.'],
];
const WEAPONS: Rule[] = [
  [/arrow$|bolt$|^ya$/, 'Ammunition. Wield the matching launcher and fire.'],
  [/^(.* )?(bow|yumi|sling|crossbow)$/, 'A launcher. Wield it, then fire ammunition.'],
  [/^(dart|shuriken|throwing star|boomerang)$/, 'Made for throwing.'],
  [/dagger$|^(knife|stiletto|athame|scalpel)$/, 'A light blade. Many of them can also be thrown.'],
  [/spear$|javelin/, 'Good in the hand and for throwing.'],
  [/^trident$/, 'A weapon for close combat.'],
  [/polearm|poleaxe|cleaver|sickle|pruning|partisan|ranseur|spetum|glaive|halberd|bardiche|voulge|fauchard|guisarme|lucern|bec de/, 'A long weapon. Apply it to hit from two squares away.'],
  [/^lance$/, 'Best used while riding.'],
  [/broad pick|mattock/, 'A two-handed weapon that also digs.'],
  [/^bullwhip$/, 'A weak weapon that can pull things.'],
  [/^aklys$|thonged club/, 'A club that can be thrown.'],
];
const ARMOR: Rule[] = [
  [/dragon scale/, 'Body armor made of dragon scales. It gives a power of that dragon.'],
  [/shirt$/, 'Worn under everything else.'],
  [/cloak|robe|apron|smock|wrapping|pall|mantelet|cape|cope|piece of cloth/, 'Worn over body armor.'],
  [/shield( of |$)/, 'Held in the other hand. You cannot use two-handed weapons with it.'],
  [/gloves|gauntlets/, 'Worn on the hands.'],
  [/boots|shoes/, 'Worn on the feet.'],
  [/helm|hat$|cap$|fedora|pot$|cornuthaum/, 'Worn on the head.'],
  [/mail|armor|jacket|coat/, 'Worn on the body.'],
];
/** Klasy z objclass.h: opis, gdy bohater nie wie, co to jest. */
const VAGUE: Record<number, string> = {
  2: 'A weapon.',
  3: 'Armor.',
  4: 'You do not know what this ring does. It could be cursed.',
  5: 'You do not know what this amulet does. It could be dangerous.',
  6: 'A tool.',
  7: 'Food.',
  8: 'You do not know what this potion does yet.',
  9: 'You do not know what this scroll does yet.',
  10: 'A book that teaches a spell. Difficult books are dangerous.',
  11: 'You do not know what this wand does. Engrave with it for a hint.',
  12: 'Money. Shops and priests take it.',
  13: 'It may be a precious stone or worthless glass.',
};
const PLAIN: Record<number, Table> = { 4: RINGS, 5: AMULETS, 8: POTIONS, 9: SCROLLS, 11: WANDS };
const RULES: Record<number, Rule[]> = { 2: WEAPONS, 3: ARMOR, 6: TOOLS, 7: FOOD };
export function about(cls: number, name: string) {
  const known = PLAIN[cls]?.[name] ?? RULES[cls]?.find(([r]) => r.test(name))?.[1];
  if (known) return known;
  if (cls === 13) {
    if (name === 'rock') return 'A plain rock.';
    if (name === 'gray') return 'A gray stone. There are several kinds.';
    if (/^worthless/.test(name)) return 'Worthless.';
    if (name === 'luckstone') return 'Affects your luck.';
    if (name === 'loadstone') return 'Very heavy, and hard to get rid of.';
    if (name === 'touchstone') return 'Rub gems on it to test them.';
    if (name === 'flint') return 'Ammunition for a sling.';
    if (NAMED_GEM.test(name)) return 'A valuable gem.';
  }
  if (cls === 10) {
    if (name === 'novel') return 'A book to read for fun.';
    if (name === 'blank paper') return 'Its pages are empty.';
    if (name === 'Book of the Dead') return 'An ancient book. It is not a usual spellbook.';
  }
  if (cls === 5) {
    if (name === 'Amulet of Yendor') return 'It looks like the Amulet you came for.';
    if (/^cheap plastic/.test(name)) return 'A worthless fake.';
  }
  if (cls === 14) return /boulder/.test(name) ? 'Walk into it to push it.' : 'Made of stone.';
  return VAGUE[cls] ?? '';
}
/** Wygląd losowany w każdej grze. */
const SHUFFLED =
  /^(plumed helmet|etched helmet|crested helmet|visored helmet|old gloves|padded gloves|riding gloves|fencing gloves|tattered cape|opera cloak|ornamental cope|piece of cloth|(combat|jungle|hiking|mud|buckled|riding|snow) boots)$/;
/** Czy nazwa rodzaju mówi, co to jest naprawdę, a nie tylko jak w tej grze wygląda. */
export function certain(c: number, m: string) {
  if (PLAIN[c]) return Object.hasOwn(PLAIN[c], m);
  if (c === 13) return m !== 'gray' && about(c, m) !== VAGUE[13];
  return [2, 3, 6, 7].includes(c) && !SHUFFLED.test(m);
}
const NAMED_GEM =
  /^(dilithium crystal|diamond|ruby|jacinth|sapphire|black opal|emerald|turquoise|citrine|aquamarine|amber|topaz|jet|opal|chrysoberyl|garnet|amethyst|jasper|fluorite|obsidian|agate|jade)$/;
/** Co można z tym zrobić: [polecenie, klawisz]. */
export function uses({ c, m, w }: Pick<InvItem, 'c' | 'm' | 'w'>): [string, string][] {
  const drop: [string, string] = ['Drop', 'd'];
  switch (c) {
    case 2:
      return [...(w ? [] : [['Wield', 'w'] as [string, string]]), ['Throw', 't'], drop];
    case 3:
      return w ? [['Take off', 'T']] : [['Wear', 'W'], drop];
    case 4:
    case 5:
      return w ? [['Remove', 'R']] : [['Put on', 'P'], drop];
    case 6:
      return /blindfold|towel|lenses/.test(m)
        ? [w ? ['Remove', 'R'] : ['Put on', 'P'], ['Apply', 'a'], drop]
        : [['Apply', 'a'], drop];
    case 7:
      return [['Eat', 'e'], ['Throw', 't'], drop];
    case 8:
      return [['Quaff', 'q'], ['Throw', 't'], ['Dip', '#dip'], drop];
    case 9:
    case 10:
      return [['Read', 'r'], drop];
    case 11:
      return [['Zap', 'z'], ['Engrave', 'E'], drop];
    case 13:
      return [['Throw', 't'], drop];
  }
  return [drop];
}
/** Co wiadomo o klątwie i błogosławieństwie. */
export const holy = (i: InvItem) =>
  i.b === 2
    ? 'Blessed: works better.'
    : i.b === 3
      ? i.c === 2 || i.c === 3 || i.c === 4 || i.c === 5
        ? 'Cursed: you may not be able to take it off or let go of it.'
        : 'Cursed: works worse or backfires.'
      : i.b === 0 && i.c !== 12
        ? 'You do not know if it is cursed.'
        : '';
/** Litera rzeczy klikniętej w ekwipunku. */
export const picked = { l: '' };
/** Opis rzeczy z okna "Do what with the ...?". */
export function menuNote(prompt: string) {
  const n = /^Do what with (?:the )?(.+)\?$/.exec(prompt)?.[1],
    same = n ? G.inv.filter(i => i.n.includes(n)) : [],
    hit = same.find(i => i.l === picked.l),
    i = hit ?? same[0];
  picked.l = '';
  if (!i) return '';
  // pytanie nie podaje litery, więc przy kilku podobnych rzeczach mów tylko to, co je łączy
  const sure = (k: 'b' | 'm') => !!hit || same.every(o => o.c === i.c && o[k] === i[k]);
  return [sure('m') && about(i.c, i.m), sure('b') && holy(i)].filter(Boolean).join(' ');
}
