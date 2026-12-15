# Zimno-gorąco: Public detective

Day 15 of [Advent of AI Slop](https://advent-of-slop.quesma.com), "Public detective".

Play it: https://nablaone.github.io/advent-of-slop-15-public-detective/

A first-person 3D game of hot and cold ("zimno-gorąco" in Polish) in a messy child's room. Something is lost under
the toys: Mum's keys, the hamster, Grandma's ring. Walk around at a child's eye height (WASD and mouse, or a touch
stick) and the public, a row of family members and pets, shouts how warm you are: lodowato, zimno, chłodno, letnio,
ciepło, gorąco, parzy. Look at the floor and click (or press DIG) to throw the mess aside. You have 12 digs per lost
thing.

## Sources

- [three.js](https://threejs.org/) for the 3D room. Toys are simple shapes and the system's emoji font. No external data, images or sounds; the sounds are made in the browser
  with the Web Audio API.

## How it was made

Built with Claude Code (model: Claude Opus 5.5), in one session: TypeScript, three.js and CSS on the Vite template, tested
in headless Chrome with Playwright. Tokens used: not measured.
