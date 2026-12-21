# How a bit shares

A bit is a post in Differ. Most people see it inside the Differ app, which
already has its own Share for the post's link, with the maker, caption,
comments and Diff it around it. So a bit that offers to share something
should offer what the app cannot: the thing a person made in it.

A bit's page address (`https://<bit>.differ.page/v/<version>/`) is only where
its files are served. Whoever opens it gets the bare page, pinned to that
version, with nothing of Differ around it. Never build a link from
`location`, and never share or copy the page's own address.

Pick the first of these that fits what the bit is for.

## 1. Post it as their own

When what someone made is worth others making theirs too and passing on (a
gift, a card, a set of tiles, a wish list), offer to post it as a bit of their
own. Their post is this bit with their result in it: its preview shows what
they made, so the feed shows their result, and whoever opens it can make one
and post it in turn.

- `preview.html` draws its first screen from one JSON field:
  `<script type="application/json" id="gift" data-differ-editable>…</script>`,
  with its id, `type="application/json"` and `data-differ-editable`, and
  nothing else in the page with that id. It holds what this post shows. Make
  the published bit's own value a good example.
- Differ sets the field in their copy's `preview.html` alone, never in
  `index.html`. So both pages read it with `await differ.field('gift')`,
  which reads it from the preview of the version the page is on (`null` where
  there is none). Never keep a second copy of it in `index.html`.
- When someone is done, a button calls
  `differ.post({field: 'gift', value, caption})` straight from the tap.
  `value` is any JSON of at most 4096 bytes, which replaces the field's
  contents in their copy's preview; `caption` is a suggested caption, at most 200
  characters, that they can change. Differ opens a page where they sign in if
  they need to and review the post before it goes out. Asked twice for the
  same post, it makes one copy.
- It answers `true` when it opened that page, and `false` when it could not:
  outside a published bit (a draft or a stage), or not right after a tap.

## 2. Share a picture

When the result is theirs alone (a score, a portrait, a card for themselves)
and others would not make their own, draw it and share it as a picture. Draw
it to a canvas at about 1080 px wide, with the bit's look, then:

```js
canvas.toBlob(async blob => {
  const file = new File([blob], 'my-result.png', {type: 'image/png'});
  const text = differ.link(state);
  if (navigator.canShare?.({files: [file]})) {
    await navigator.share({files: [file], text: text || undefined})
      .catch(error => { if (error.name !== 'AbortError') throw error; });
  } else {
    // Offer the picture as a download instead.
  }
}, 'image/png');
```

Call it straight from the tap. `differ.link(state)` puts the link to the bit's
post beside the picture, so it leads back to the bit.

## 3. Share a link

Only when neither fits, and the bit has a reason to send its own link that
the app's Share does not cover (it is often embedded on other sites, or the
link carries what someone made), offer one.

- `differ.link(state)` answers the post's link,
  `https://app.getdiffer.com/bit/<bit>`, and with a state, `#open=` and that
  state, any JSON of at most 4096 bytes. Whoever opens it gets the bit in
  Differ, and the open bit hears the state as `differ.on('open', fn)` does a
  preview's `differ.open(state)`. It answers `null` outside a published bit.
- `differ.share({text, state})`, straight from a tap, shares that link: through
  the Differ app's own share sheet in the app, and through the browser's, or
  by copying it, elsewhere. `text` is an optional line, at most 500
  characters. It answers `'shared'`, `'copied'`, `'cancelled'` or
  `'unavailable'`.

A link opens the bit's current version, so read an old state as you can. Keep
a state small: what someone chose, not what the page shows.

`differ.share` and `differ.post` only work right after a tap, so call them
straight from one, never on a timer or as the page loads.
