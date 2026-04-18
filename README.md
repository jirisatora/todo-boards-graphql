# TODO Boards (GraphQL)

## Popis projektu
Tento projekt je vzorová aplikace napsaná v Nest.js + GraphQL, která umožňuje vytvořit si účet a začít si vytvářet tabule s poznámkami (todos).

## Spuštění aplikace
Nejdříve je potřeba nainstalovat balíčky:
```bash
npm install
```
Poté je potřeba spustit Postgres a Redis databázi v dockeru následujícím příkazem:
```bash
docker-compose up
```
Dále je potřeba zkopírovat soubor .env.example, přejmenovat jej na .env a vyplnit hodnoty env proměnných.

Potom je potřeba spustit migraci aby se inicializovala databáze:
```bash
npm run migration:up
```

A samotnou aplikaci jde poté spustit pomocí příkazu:
```bash
npm run start:dev
```

## Testy
### Spuštění unit testů
Unit testy je možné spustit následujícím příkazem:
```bash
npm run test
```

### Spuštění e2e testů
Před prvním spuštěním testů je potřeba spustit následující příkaz, který pro testování rozběhne v Dockeru Postgres a Redis databázi.
```bash
npm run test:e2e:prepare
```
Poté je možné e2e testy spustit následujícím příkazem:
```bash
npm run test:e2e
```