# Genetic Load Organizer — rozložení nákladu genetickým algoritmem

Webová aplikace, která **genetickým algoritmem rozmisťuje bedny na korbu
nákladního auta** — co nejvíc zaplnit plochu a přitom rozumně rozložit váhu —
a celý průběh optimalizace vykresluje v reálném čase do plátna. Běží celá
v prohlížeči — žádný server, žádná instalace.

### ▶︎ Živá verze: **[www.saiko.cz/load-organizer](https://www.saiko.cz/load-organizer/)**

![Přehled aplikace](docs/overview.png)

> Modernizovaná (TypeScript + Canvas) verze mé diplomové práce z roku 2006
> (UHK). Původní desktopová Java aplikace zůstává pro referenci v adresáři
> [`OLD/`](OLD/), text práce je v [`docs/`](docs/uhk-saiko-diplomova-prace-2006.pdf).

---

## Co to umí

- **2 enginy** k porovnání — plný genetický algoritmus a náhodný baseline
- **Živá vizualizace** — náklad se přeskládává, jak se zlepšuje; výpočet běží ve
  **Web Workeru**, takže UI zůstává plynulé
- **Knihovna 34 beden** (reálná data z původní práce) — zaškrtni, co naložit,
  nebo použij přednastavené scénáře (palety / smíšený náklad / velké kusy / celý sklad)
- **Nastavitelné vozidlo** — návěs, sólo, kontejner, dodávka, nebo vlastní
  rozměry a nosnost
- **Rotace beden o 90°**, packing od kteréhokoli ze 4 rohů
- **Vyvážení váhy** — fitness zohledňuje rozložení předek/zad i levá/pravá
- **Nastavitelné parametry GA** — velikost populace, růst, hloubka optimalizace,
  krok posunu, podmínka zastavení
- **Automatické zastavení**, jakmile se řešení přestane zlepšovat
- **Export** — PNG korby a JSON s výsledným rozložením

## Jak to funguje

Každé řešení (chromozom) je seznam beden umístěných na korbě. Nová bedna se
**vsune od jednoho z 8 rohů/směrů** a posouvá se, dokud nenajde volné místo bez
překryvu (greedy dekodér). Kvalitu řešení udává **fitness**:

```
fitness = zaplněná_plocha
        + (váha_vepředu / celková_váha) · 100
        + (1 − |0,5 − váha_vlevo / celková_váha|) · 100
```

— tj. odměňuje zaplněnou podlahovou plochu, váhu blíž ke kabině a vyrovnané
rozložení do stran. Genetické operátory pak řešení vylepšují:

| Operátor | Princip |
|---|---|
| **mate** | Vezme lepší polovinu (předek/zad a levá/pravá) ze dvou rodičů a zbytek doplní |
| **optimize** | Ponechá hustší polovinu, řidší přeskládá; rekurzivně do zadané hloubky |
| **randomize** | Odebere až třetinu beden a znovu doplní |
| nové náhodné jedince | Udržuje rozmanitost populace |

Po každé generaci se populace seřadí podle fitness a ořízne zpět na cílovou
velikost (s volitelným růstem). **Engine „náhodný"** vynechá operátory a slouží
jako baseline pro porovnání.

## Spuštění

```bash
npm install
npm run dev       # vývojový server na http://localhost:5173/
npm run build     # produkční build do dist/ (statické soubory)
npm run preview   # náhled produkčního buildu
npm run verify    # headless kontrola korektnosti enginu
```

Výsledek `npm run build` je čistě statický — nahraješ ho kamkoli
(GitHub Pages, Netlify, …). `base: "./"` zajišťuje funkčnost i na sub‑cestě.
Časté úkoly zabaluje i [`Makefile`](Makefile) (`make help`).

## Galerie

Genetický algoritmus zaplní korbu a co se nevejde, nechá ve skladu. Malé bedny
(žluté/oranžové) se dají naskládat hustě, velké kusy (zelené/červené) je nutné
poskládat chytře; trojúhelníček v rohu značí otočenou bednu:

| Smíšený náklad (návěs, 87 %) | Velké kusy (návěs) |
|---|---|
| ![Smíšený náklad](docs/mixed.png) | ![Velké kusy](docs/large.png) |

Stejný typ nákladu na menší sólo korbě — část beden se nevejde, algoritmus
vybírá ty, které plochu zaplní nejlíp:

![Sólo korba](docs/solo.png)

## Architektura

```
src/
  model/problem.ts     bedny, korba, geometrie + fitness a rozdělení na poloviny (Layout)
  engines/engine.ts    greedy dekodér + operátory mate/optimize/randomize + 2 enginy (žádné DOM)
  worker/ga.worker.ts  genetická smyčka na pozadí (start/pause/stop, auto‑stop)
  render/renderer.ts   vykreslování korby shora do Canvasu (fit transform, HiDPI)
  presets.ts           knihovna 34 beden + presety vozidel a scénářů
  main.ts              propojení UI ↔ worker ↔ renderer
```

**Stack:** TypeScript (strict) + Vite + HTML5 Canvas, bez běhových závislostí.
Genetický algoritmus běží v samostatném vláknu (Web Worker), hlavní vlákno jen
překresluje aktuální nejlepší rozložení přes `requestAnimationFrame`.

Korektnost enginu (žádné překryvy, vše v mezích korby, monotónní fitness)
ověřuje headless test `scripts/verify.ts` (`npm run verify`); screenshoty do
`docs/` generuje `scripts/screenshots.mjs` (headless Chromium / Playwright,
`make screenshots`).

## Původní Java verze

V [`OLD/`](OLD/) je původní desktopová aplikace (Java, Swing, Maven) z roku 2006.
Je to plnohodnotný dokumentový editor (knihovna beden v XML, ukládání rozložení,
ruční úpravy) a obsahuje stejný genetický engine i knihovnu beden. Historie
souborů je zachována (přesun přes `git mv`). Text diplomové práce je
v [`docs/uhk-saiko-diplomova-prace-2006.pdf`](docs/uhk-saiko-diplomova-prace-2006.pdf).

## Licence

GPL‑3.0‑or‑later · © Dušan Saiko
