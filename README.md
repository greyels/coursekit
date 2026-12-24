# Coursekit

Build the app first (see [Development](#development)). Then open `dist/index.html` in a recent desktop browser. The app runs offline. The HTML file contains the map reader, the editor, a font and a fictional practice map. It has no server or account.

## Plan a course

1. Choose **Open map** or drop an OCAD base map onto the window. Files stay on this device. The original map stays unchanged.
2. Check the scale in the lower left. Click it to edit the scale if needed.
3. Choose **Start** and click the map. Click the controls in running order. Choose **Finish** and click the finish location. Press Escape to return to selection.
4. Click a symbol in the on-map legend to edit it. Drag any marker to move it. Drag a control number to move only the number, up to 15 mm from its control. **Reset number position** in the control window puts it back. To show a map detail under a line or circle, choose **Cut** (the scissors) and drag along the line or circle. Drag the ends to change a gap, or click its **x** to delete it. **Undo** takes back the last cut. All courses with a control show the same gaps in its circle. Moving the control removes them. Gaps in a line belong to one course. Where two lines cross, one line gets a gap automatically. To turn this off, open **Export > Symbols and legend**. To add a control between two points, move the mouse over the line and click the plus sign, or drag it to the new place. Click a marker or its row menu to edit, insert or delete a point. Drag a grip to change the order. The arrows in the edit window also work on touch screens.
5. Scroll or pinch to zoom. Drag the background to pan. Click a row to center the map there. Use **Fit course** to see all the points.
6. Click the pencil to change the course name and estimated pace. The initial pace is 8 min/km. All lengths are straight lines. The estimate ignores slope, terrain and detours.
7. Choose **Export** to save a copy. Ctrl+S or Command+S saves the project. Ctrl+Z or Command+Z undoes a change. Add Shift to redo.

## Several courses on one map

Click **New course** to add a course. You can copy the current start and finish. Click the course name to switch or duplicate a course. Use the menu beside the pencil to delete one. Undo and redo cover all courses.

Choose **All controls** in the course switcher to see every control once, including sites on draft courses. The map shows codes without connecting lines. The list shows which courses use each site. You can move and rename shared controls here. Add, remove and reorder visits on individual courses.

**All controls** has its own editable legend and print area. To make an ordered route, select **New course** in this view and check **Include all … controls in code order**. You can copy a shared start and finish if the map has one of each. The new route shares site locations and keeps its own sequence.

Each code identifies one physical site. Choose **Reuse** to add a visit by code. In Control mode, click a dashed circle to use a control from another course. Click an existing circle to revisit it. Two visits to one control appear as a combined label such as 1/4.

Moving or renaming a control changes all visits with that code. A move across courses needs confirmation. Deleting a visit affects only the selected row. Start and finish positions are independent after copying.

The browser keeps one project per map when local storage is available. Reopen the same map to continue. Save a project before changing browsers, moving the app or opening another project on the same map.

## Choose the area to save or print

1. Open **Export > Set print area** or click the crop icon above the zoom buttons. **Export > A4 PDF** opens the same preview.
2. Drag the map inside the orange frame. The shaded part will be left out. Select **Use map view** to fit the visible part of the editor into the frame. The frame may include extra space to match the page shape.
3. Use **+** and **−** below the map to change the print scale. You can also choose a standard scale and portrait or landscape orientation. Click inside the frame and use the arrow keys to move it by 1 mm on paper. Hold Shift to move by 10 mm.
4. Choose **Save area** to keep the selection for PDF, PNG and SVG. **Download PDF** also saves changed areas. Cancel discards the preview changes. Choose **Reset** then **Save area** for automatic PDF framing and full map images.

To inspect small symbols, scroll or pinch over the preview, or use the magnifying glasses at the top to zoom up to 600%. While zoomed, drag or use the arrow keys to pan around the sheet. **Fit page** returns to the full frame. Preview zoom and panning leave the print scale, crop and exports unchanged.

The project stores each course's center, scale and orientation. It retains the full original map. The legend sits inside the map area. Review the preview after editing the course or changing the legend position. The preview asks for confirmation if the frame may cut off symbols or the legend may cover the course.

## Print A4 maps

Choose the current course, **All controls** or all complete courses. A complete course has a start, at least one control and a finish. The current page can also show a blank map or a draft. You can add an overview of the control codes for the selected courses.

Click a page name to adjust its area. Moving the print area with the full frame visible only changes the selected page. In a multi-page export, uncheck the shared settings option to change the scale or orientation menu for one page only.

The map fills each page inside a 7 mm margin, with no header. The legend on the map shows the course name, length and control codes. They refer to the full course even when you crop the map. Print the 300 dpi PDF at 100%. The print scale does not change the source map or the leg distances.

## Set symbol sizes and edit the legend

Open **Export > Symbols and legend**. Set the circle diameter and number size separately in millimeters. The preview, map editor and exports use the saved sizes. For a multi-page PDF, use **Page to edit** to select a course or the overview.

The editor and PDF, PNG and SVG exports use the same eight-column control description sheet. The first two boxes show the visit number and control code. The start triangle and the distance from the last control to the finish follow the course automatically.

When you add or move a control or start, Coursekit suggests pictograms from nearby map features. It uses the geometry and symbol numbers in the OCAD file, or the features drawn on the demo. This works offline. Check the suggestions before printing, especially at complex junctions or on maps with custom symbols. Unsupported features and locations without a close match can leave boxes empty.

Click or tap a box in the legend on the map. Choose a pictogram, clear it or add a text description, then select **Done**. The map shows a preview as you edit. **Cancel** or Escape discards the changes. A manual selection fixes that row's symbols until you choose **Use automatic symbols**. Text notes alone leave automatic detection on. Click the heading to change the title and position.

Choose **C** to specify which feature, **D** for the main feature, **E** for its appearance or a second feature, **F** for dimensions, junctions, crossings or bends, **G** for the flag location and **H** for other information. Search by name or filter the longer lists by category. In **F**, choose the measurement type, enter metres and click **Set size**.

Use **After visit** to add a taped route, mandatory crossing or passage, map exchange or flip. Each instruction belongs to a single visit. Click the start row to enter the distance from the timed start to the triangle. Click the finish row to choose how the route to the finish is marked.

The pictograms follow the [IOF 2024 control descriptions](https://orienteering.sport/iof/rules/control-descriptions/) and use geometry adapted from Purple Pen. See [symbol credits and licence](SYMBOLS-LICENSE.txt).

Optional text descriptions appear alongside the grid. **Export > Symbols and legend > Edit legend** also lets you edit all the rows and restore hidden entries.

You can change the title, hide entries or choose a corner under **Legend position**. Automatic placement tries to avoid the course. Each edit applies to all visits to that code on the page. The overview lists sites by code with the courses that visit them. It uses the first available symbols from the selected courses unless you edit them on the overview. **Show legend on the map** controls visibility. **Reset legend** clears the page's edits and restores automatic placement.

Use **Save changes** or **Download PDF** to keep the settings. A saved project includes those settings for each course.

## Files

- **.coursekit** contains all courses, the active selection and a copy of the original map. Use Open map to restore it. Anyone with this file also has the map. This version can read earlier single-course projects.
- **.pdf** contains one A4 page per selected course, plus the optional overview. The legend lists visit numbers, control codes and any descriptions you enter.
- **.png** contains the selected area or the full map with the course at up to 18 megapixels. The display settings for opacity and numbers only affect the editor.
- **.svg** shows the selected area or the full map with dimensions in millimeters. The SVG retains vector data outside the frame. Use PNG when you only want to share the visible area. Print at actual size and check a known distance before use.
- **.xml** exports the active complete course as IOF 3.0 CourseData. It uses map coordinates in millimeters, with positive y down. Check alignment in the receiving program. The [IOF schema](https://raw.githubusercontent.com/international-orienteering-federation/datastandard-v3/master/IOF.xsd) defines the format.

## Limits

The importer accepts OCAD versions 10, 11, 12 and 2018, up to 100 MB. The real map tested was OCAD 12. Rendering uses ocad2geojson. Fonts, complex symbols and linked backgrounds may differ or be missing. Check the result against the original. Existing course graphics are not converted to editable controls. Use the base map when possible.

Coursekit supports manual course planning. It does not choose runnable paths, validate sites, or write new OCAD files.

## Local example

If included, open `dist/training/Hardtwald-v25.coursekit` to edit the Blau, Rot and Schwarz courses. The project uses the Hardtwald Ost base map and the v25 course positions, sequences and pictograms transcribed from the three course PDFs. The four-page example is `dist/training/Hardtwald-v25-A4.pdf`. The app itself contains no Hardtwald map data.

## Development

Use Node.js 22 or later. Run these commands in the app folder.

```sh
npm ci
npm test
npm run build
```

For browser checks, install the matching Playwright Chromium build with `npx playwright-core install chromium`. Run `npm run test:browser` on the demo. To exercise the importer, pass a local file and its expected scale.

```sh
TEST_MAP=/path/to/map.ocd TEST_SCALE=7,500 npm run test:browser
```

The build includes third-party notices in the HTML. The OCAD reader and renderer come from [ocad2geojson](https://github.com/perliedman/ocad2geojson) under AGPL-3.0-or-later.

## License

Coursekit is licensed under the GNU Affero General Public License, version 3 or later (AGPL-3.0-or-later). See [LICENSE](LICENSE).

The control description pictograms have their own credits and terms. See [SYMBOLS-LICENSE.txt](SYMBOLS-LICENSE.txt).
