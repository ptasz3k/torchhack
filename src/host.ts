// To, co zależy od wersji gry. Bez importów, bo wasm/local.ts musi ruszyć przed resztą interfejsu.

/** Zapis odczytany z pliku, jeszcze niewstawiony do przeglądarki. */
export interface PendingSave {
  name: string;
  /** kiedy plik powstał; null, gdy nie wiadomo */
  date: Date | null;
  /** postać o tym imieniu już tu ma grę */
  exists: boolean;
  put(): Promise<void>;
}
/** Przenoszenie zapisów między przeglądarkami. */
export interface SaveTransfer {
  pack(name: string): Promise<Blob>;
  /** Sprawdza plik; błąd ma opis dla gracza. */
  unpack(file: Blob): Promise<PendingSave>;
}
/** Koniec gry, której przeglądarka nie dała zapisać; istnieje już tylko w pamięci tej karty. */
export interface Unsaved {
  name: string;
  /** kopia bohatera do pliku; null, gdy już nie żyje */
  pack: (() => Promise<Blob>) | null;
  retry(): Promise<void>;
}
/** Ustawia to wasm/local.ts; wersja natywna trzyma zapisy w zwykłych plikach. */
/** Własne opcje NetHacka w tej przeglądarce. */
export const RC = 'nh3d-rc';
export const host: { saves: SaveTransfer | null; unsaved: Unsaved | null } = { saves: null, unsaved: null };
