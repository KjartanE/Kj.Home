# kj.home

Kjartan Einarsson's personal site: a single drawing sheet where a visitor picks a Sketch or a Genuary Day from the Rail and plays with it, or looks at it, on the Stage.

## Language

### The work

**Sketch**:
One interactive creative-code piece on the site, such as Penrose, Mandelbrot or Life. The Sketches are one Set.
_Avoid_: project, experiment, visualization, demo, piece

**Set**:
A group of sheets numbered on their own: the Sketches, and each Genuary year. The Rail shows every Set, and the open one's Tabs. A Genuary year shows once it has its first Day.
_Avoid_: collection, category, folder, section

**Day**:
One Genuary piece, made for that day's prompt (genuary.art) and numbered by its day of January. Its title is the prompt. It is shown on the Stage by its Pictures until it has a Port; then it runs live on its Plate in its own look, its Pictures a step away in its Controls.
_Avoid_: entry, post, daily, piece

**Pictures**:
The images kept from a Day, shown one at a time on a Plate centred on the Stage, its still first: the one its cover sheet shows. A Day that runs live keeps them a step away, after its Port. Only images: no videos are kept.
_Avoid_: media, gallery, assets

**Export**:
What a live Day's `save png · record` make, under the dev server only: the moment showing as a PNG, or an MP4 recorded from the Day's start a frame at a time, at its full size, into `exports/` on the machine. A Day's Pictures are made from what is kept of them.
_Avoid_: download, capture, render

**Port**:
A Day's code running on the site under the Sketch contract, drawing the Day in its own look on its Plate: 2026's rewritten from January's code, and from 2027 written in the site. A Day with a Port runs live: it opens on it, its Pictures a step away in its Controls.
_Avoid_: live piece, remake, rewrite

**Cover sheet**:
A Genuary year's sheet 00: every day of its January on the Stage at once, a cell each with the Day's still and prompt, laid on heavy rules.
_Avoid_: index page, gallery, overview, landing page

**Project**:
A piece of work described on the résumé, paid or personal. Never a Sketch.

### The surface

**Paper**:
The surface everything sits on, ruled with faint lines every 8px and a heavier warm line every 24px, and, behind an open sheet, a bold line every 120px crossing at the Stage's centre; whatever shows where no Sketch is drawing. Those are its sizes as written: the site draws everything at 120%, so on screen they are 9.6, 28.8 and 144px. It is white with near-black ink, or the dark Paper (dark grey with white ink) when the visitor's system is set to a dark appearance; the ` key swaps between them for the rest of a visit. Sketches draw in the ink of whichever is showing.
_Avoid_: page background, theme, grid

**Chrome**:
Everything on screen that a Sketch doesn't draw itself: the Paper, the Rail and all it holds, and the Stage's frame.
_Avoid_: UI, interface

**Rail**:
The part of the Chrome that holds the name and the Sets with the open Set's Tabs, then the open sheet's Caption and Controls.
_Avoid_: sidebar, menu, nav, header, selector

**Tab**:
One entry in the Rail; selecting it puts its sheet (a Sketch, a Day or a cover sheet), or the About text, on the Stage.
_Avoid_: link, menu item, nav item

**Register**:
A Set's Tabs as numbered cells of one heavy square, ruled in ink and sharing their rules, eight to a row: how the Sketches list themselves by Sheet number, and how a Genuary year lists its days, 00 its cover sheet. Each cell's tooltip names its sheet. A day not done yet is soft; the open one is inked solid.
_Avoid_: grid, calendar

**Stage**:
The framed region where the selected Tab's content runs, one at a time.
_Avoid_: canvas, main canvas, viewport

**Plate**:
The box ruled in ink that a Day's picture, or its Port running live, sits on: whole pairs of heavy squares each way, centred on the Stage's crossing, the Paper around it.
_Avoid_: frame, card, canvas

**Zone marks**:
The numbers 1 to 8 along the top and bottom of the Stage's frame and the letters A to F down its sides, printed in the margin around it as on an A3 drawing sheet. Wide screens only, and never over a Sketch.
_Avoid_: rulers, grid labels, coordinates

**About**:
The one Tab that holds text instead of a Sketch: a short résumé, labelled with Kjartan's name.
_Avoid_: bio, résumé page, landing page

### A sheet's parts

**Sheet**:
What one Tab puts on the Stage: a Sketch, a Day or a cover sheet. Each is one sheet of its Set.
_Avoid_: page, item, entry

**Sheet number**:
A sheet's place in its Set, printed on its Tab and in its Title block: 01 up for the Sketches, in the order they joined, a Day's day of January (out of 31, whether or not every Day is done), 00 for a cover sheet.
_Avoid_: index, id

**Title block**:
The ruled box at the top of the Rail's details where the open sheet's Caption is printed, with its Sheet number, its Status line and who drew it. On a phone it folds to one row (title, Sheet number, Status line) so the Controls follow straight after it, and the rest of it closes the Rail's details, after the Controls.
_Avoid_: info panel, header, card

**Caption**:
The open sheet's title, the line under it and its tech, printed in its Title block: a Sketch's one-line description under its title; a Day's prompt as its title, with the prompt's longer line under it, or the prompt again where it has none.
_Avoid_: info panel, description card

**Controls**:
The inputs that change the open Sketch's or live Day's settings, or pick among a Day's Pictures, shown in the Rail below its Caption.
_Avoid_: panel, settings menu, HUD

**Note**:
A short line of sourced history about what the open sheet shows, as Geometry gives each figure: printed in soft ink in its Controls, its source kept beside it in the code. It gives a claim as its source's, never as the sheet's own.
_Avoid_: fact, tip, caption, description

**Status line**:
The Title block's status cell, where the open sheet says what's happening: loading or an error when it has something to say, otherwise running, paused, or why it's paused. A Sketch or live Day where nothing moves on its own, such as Mandelbrot, reads still and has no pause; so do a cover sheet and a Day shown by its Pictures. A Sketch that draws sound reads waiting until a source is chosen.
_Avoid_: toast, notification, alert

**Saved state**:
The settings and view a visitor last left a Sketch or a live Day in, kept in their own browser and restored on their next visit. Never what had been drawn or how far it had run.
_Avoid_: preset, session, snapshot, history

**Preset**:
A named set of settings for a Sketch, picked or saved on purpose, such as the patterns in Spirograph's catalogue, Mandelbrot's saved views or Butterchurn's Milkdrop looks.
_Avoid_: saved state
