# Ronen Jain - Portfolio Site

Live at [ronenjain.com](https://ronenjain.com).

Plain HTML, CSS and JavaScript, with no build step.

- Run it locally: `python3 -m http.server 8666`, then open http://localhost:8666
- Publish it: `firebase deploy --only hosting`
- After changing a CSS or JS file, raise its `?v=` number in `index.html` so browsers load the new copy.
