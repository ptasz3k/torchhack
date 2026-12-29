#!/bin/sh
# Ruch po dniach (UTC): osoby = różne pary sieć + przeglądarka, bez robotów. Użycie: stats [ile dni]
awk -F '\t' -v days="${1:-30}" '
  { split($1, d, "T"); day = d[1]; all[day] = 1 }
  tolower($4) ~ /bot|crawl|spider|slurp|preview|monitor|uptime|headless|curl|wget|python|go-http|^-?$/ { bots[day]++; next }
  {
    who = $3 "\t" $4
    if (!((day, $2, who) in seen)) { seen[day, $2, who] = 1; people[day, $2]++ }
    if (!(($2, who) in ever)) { ever[$2, who] = 1; total[$2]++ }
    n[day, $2]++
  }
  END {
    fmt = "%-12s %9s %9s %9s %9s %9s\n"
    printf fmt, "day", "visitors", "players", "visits", "games", "bots"
    for (i = days - 1; i >= 0; i--) {
      x = strftime("%Y-%m-%d", systime() - i * 86400)
      if (x in all) printf fmt, x, people[x, "visit"]+0, people[x, "play"]+0, n[x, "visit"]+0, n[x, "play"]+0, bots[x]+0
    }
    printf "\nall time: %d visitors, %d players\n", total["visit"], total["play"]
  }' /logs/stats.log
