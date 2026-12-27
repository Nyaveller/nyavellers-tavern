# From the creator

## New bots by themselves

Put your Chub name in `news.json` as `chub`. Your newest public Chub bots, up to 48, then show up and are announced on their own, within about 6 hours. Nothing else to do.

JanitorAI does not allow apps to look things up, so bots that are only there have to be added by hand, as below.

## Everything else

`news.json` decides everything that shows up in "From the creator". Change it, refresh SillyTavern, done.

## Add a bot

For bots that are not on Chub, or that you want pinned first. Copy one block in `news.json` and change it:

```json
{
    "name": "My Bot",
    "description": "One or two lines about them.",
    "picture": "my-bot.png",
    "link": "https://the-page-of-your-bot",
    "adult": true,
    "added": "2027-01-31"
}
```

- `picture` is a file in this folder, or an https link to one.
- `link` gives people a button to the bot's page. Use this for 18+ and paid bots.
- For one-tap add, put the card in this folder and use `"card": "my-bot.png"` instead of `link`. A `.png` card already has its picture inside, so `picture` can be left out.
- `adult` must be `true` or `false`. If it is missing, the bot counts as 18+ and stays hidden until someone turns 18+ on.
- `added` announces the bot once to each person, for 30 days after that date. Leave it out for no announcement.
- `"tags": ["Fantasy", "Romance"]` is optional.
- An entry with the same name as a Chub bot replaces it, for example to give it a safe cover.
- Don't rename a bot later. The name is how the app knows that someone already has it.

At the top of the file, `name` is the name people see, and `support` is your support link (https), or empty for no button.

Check your changes with `node check-news.mjs` in the folder above. It says what is wrong in plain words.

## Put it online later

It only needs a place that serves plain files, such as a free GitHub repository or GitHub Pages. No server, account system or database. It can be a different repository from the app.

1. Upload `news.json` with its pictures and cards. File names keep working when they sit next to it.
2. Put the address of the online `news.json` in `settings.json`, as `address`. `backup` is a second address that is tried when the first one fails, so the file can move without breaking copies people already have.

New bots then show up without an app update. The app looks at most every 6 hours, keeps the last good copy, and shows nothing if it never got one.

GitHub does not allow sexual content. For 18+ bots, upload only a safe cover and a neutral description, and use `link`. Never upload the card itself.
