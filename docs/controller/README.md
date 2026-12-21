# One controller, three drawings

The deliverable decides the tool. A product idea can be an illustration, a mind map or both.

| Ask for | Output |
| --- | --- |
| Illustrate the physical playback controller | [Editable Plotter source](controller.svg) and [standalone SVG](controller-flat.svg) |
| Show how one click moves the playhead | [Weld story with three moments](playback.json) |
| Mind-map ideas for this product | [Weld panels and wires](ideas.json) |

![Top view of the controller](controller-flat.svg)

The wheel spans two key pitches. This concept borrows the pitch construction from Plotter’s “A keyboard, in detail”. The unit is relative. Text falls back to sans-serif without Cal Sans. The artwork uses [Plotter](https://github.com/pasqualevitiello/plotter/tree/83c627fb43dba4aa6e2145edd83cb134dcb26479/skills/plotter) and its generated role styles under the [MIT license](Plotter-LICENSE).

## Try it in Weld for Mac

From a terminal on the board in this directory, run each line to create the two native examples. Both work without Plotter.

```sh
weld draw - < playback.json
weld draw - < ideas.json
```

To enable illustration guidance, put the complete trusted Plotter skill folder at `~/.weld/skills/plotter` with its SKILL.md, assets, references, scripts and licenses intact. Restart this build of Weld. The Mac app checks for that file at launch. It does not download or run the skill itself. The agent needs permission to read the folder and run the drawing tools.

Try “Illustrate a pocket playback controller and separately mind-map ideas for its controls.” Check for an editable SVG preview and a separate set of native nodes and wires. This choice is agent guidance. If the agent cannot read the skill, the existing diagrams still work.
