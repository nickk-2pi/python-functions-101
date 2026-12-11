// Convert an Obsidian .excalidraw.md drawing to a plain .excalidraw file that excalidraw.com can open.
// Setup:  npm install lz-string
// Usage:  node Excalidraw/Scripts/convert-to-excalidraw.js input.excalidraw.md output.excalidraw
// Overwrites the output file. Embedded images are not converted.
const fs = require("fs");
const LZString = require("lz-string");

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error("Usage: node convert-to-excalidraw.js input.excalidraw.md output.excalidraw");
  process.exit(1);
}

const match = fs.readFileSync(input, "utf8").match(/```(compressed-json|json)\r?\n([\s\S]*?)\r?\n```/);
if (!match) throw new Error("No Excalidraw drawing data found in " + input);
const json = match[1] === "json" ? match[2] : LZString.decompressFromBase64(match[2].replace(/[\r\n]/g, ""));
const drawing = JSON.parse(json);

// Fields the Obsidian plugin adds that excalidraw.com does not need.
const pluginOnly = ["rawText", "hasTextLink", "labelPosition", "moveMidPointsWithElement"];
for (const element of drawing.elements) for (const key of pluginOnly) delete element[key];

const scene = {
  type: "excalidraw", version: 2, source: "https://excalidraw.com",
  elements: drawing.elements,
  appState: { gridSize: 20, gridStep: 5, gridModeEnabled: false, viewBackgroundColor: drawing.appState?.viewBackgroundColor ?? "#ffffff" },
  files: drawing.files ?? {},
};
fs.writeFileSync(output, JSON.stringify(scene, null, 2));
console.log(`Wrote ${scene.elements.length} elements to ${output}`);
