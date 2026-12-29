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
/** Ustawia to wasm/local.ts; wersja natywna trzyma zapisy w zwykłych plikach. */
export const host: { saves: SaveTransfer | null } = { saves: null };
