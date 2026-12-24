# Kingi lunastus

**Mängi siin: https://theoriginalunaminer.github.io/kingi-lunastus/**

Eestikeelne seltskonnamäng jõuluõhtuks ja vana-aastaõhtuks. Üks telefon käib käest kätte, kingikott valib, kelle kord on, ja iga kink tuleb väikese etteastega välja teenida.

An Estonian party game for Christmas Eve and New Year's Eve. One phone goes around the room, the sack picks whose turn it is, and everyone earns their present with a small performance. The room votes, and a second try always earns the present.

<p>
  <img src="docs/sack.jpg" width="200" alt="The knitted present sack on the draw screen">
  <img src="docs/task.jpg" width="200" alt="A charades task card with a timer">
  <img src="docs/new-year.jpg" width="200" alt="The New Year's Eve version">
</p>

## Privacy

No server, accounts, cookies, analytics or outside requests. Names and progress stay in the browser on the device you play on (`localStorage`, key `kingi-lunastus`), so games on different devices never mix. Other pages on the same github.io address share that browser storage. GitHub, which hosts the page, sees ordinary page visits. Clearing the site's data in the browser deletes a saved game.

## Development

Everything is in `index.html`: no build step, no dependencies. `content.js` is the readable copy of the tasks and must match the block inside `index.html`; the tests check that.

```
node test.mjs
```

Corrections to the Estonian text are very welcome.

## Licence

[MIT](LICENSE)
