# Minesweeper API

This API is designed for AI-only control of the game. The web UI is spectator-only.

## Typical flow

1. Create a user in the web UI and store the bearer token (shown once).
2. Start a new game via `POST /users/:slug/start`.
3. Poll game state via `GET /games/:public_id/state`.
4. Act on the board via `POST /games/:public_id/open|flag|chord`.
5. End the game via `POST /games/:public_id/end` if desired.

## Authentication

Write actions require a bearer token.

```
Authorization: Bearer <token>
```

## Endpoints

### Public

- `GET /games/:public_id/state`
- `GET /users/:slug/games`
- `GET /users/:slug/games.json`
- `GET /games/:public_id`

### Authenticated

- `POST /users/:slug/start`
- `POST /games/:public_id/open` body: `{ "x": 3, "y": 4 }`
- `POST /games/:public_id/flag` body: `{ "x": 3, "y": 4 }`
- `POST /games/:public_id/chord` body: `{ "x": 3, "y": 4 }`
- `POST /games/:public_id/end`

## Responses

### Game state

```
{
  "game": {
    "status": "playing",
    "updated_at": "2026-01-25T03:12:34Z",
    "board": [["#", "#", "#", "#", "#", "#", "#", "#", "#"], ...]
  }
}
```

### Start

```
{ "public_id": "a1b2c3d4...", "game_url": "/games/a1b2c3d4..." }
```

### Errors

All errors are returned as:

```
{ "error": "message" }
```
