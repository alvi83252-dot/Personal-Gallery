# Virtual Mall Studio

A local-first 3D shopping mall editor built with React, Vite, Three.js, React Three Fiber, and Drei.

## Run locally

1. Install Node.js (LTS).
2. From this folder, run `npm install`.
3. Run `npm run dev`.
4. Open the local URL printed by Vite (normally `http://localhost:5173`).

The first visit is an extended scroll-through of real 360° seasonal panoramas. Reaching the end of the scroll opens the mall automatically (choose **Enter the mall** to skip ahead), where a one-step prompt offers to place your first photo on a shelf or jump into the editor. **Skip intro next time** opens the last saved project directly on later visits.

## Upload photos from other devices

The mall can share its shelf list and its shelf photos with other devices on the same network, with no cloud service. Photos are stored on the computer that runs the server, in `local-share/` (ignored by git).

1. On the computer that hosts the mall, run `npm run dev -- --host` and open the network address it prints on your phone. To use a production build instead, run `npm run build` and then `npm run share`.
2. On the other device, open `/upload` (for example `http://192.168.1.20:5173/upload`) and choose a photo, a shelf, a panel and the dates it should be visible.
3. The mall picks the photo up within about fifteen seconds and shows it on that shelf on every device.

Only the device that uploaded a photo can delete it. The mall owner can delete any photo: the server prints an owner delete code at startup (or set `SHARE_ADMIN_CODE`), and it is entered under **Owner access** on the upload page.

## Deploy to Vercel

This is a static Vite app; `vercel.json` already sets the build (`npm run build`), the `dist` output, an SPA fallback, and long-lived caching for the 3D assets.

1. Push this repository to GitHub, GitLab, or Bitbucket.
2. In Vercel, choose **Add New → Project** and import the repository.
3. Keep the detected Vite settings and deploy.

Or from this folder with the Vercel CLI:

```bash
npx vercel         # preview deployment
npx vercel --prod  # production deployment
```

Projects, schedules, and uploaded photos live in the visitor's browser (localStorage and IndexedDB), so the deployment needs no database or server. Each device keeps its own workspace.

## Working features

- **Cinematic entry:** an 800vh scroll progression pans through real 360° spring, summer, autumn, winter, and indoor HDR panoramas. Reaching the end enters the mall automatically. Lightweight 2D petals, falling leaves, snowfall, seasonal color, and a bright threshold glow add atmosphere without modeled intro scenery. Reduced-motion preferences are respected.
- **First display prompt:** on the first visit to a project, a single-screen prompt turns one uploaded photo into a shelf display and walks the camera to it, with **Edit my mall** to switch straight into the editor instead.
- **First-person mall:** human-height WASD movement, pointer lock, mouse look, smooth acceleration, collision checks, Shift sprint, Space jump, an interaction reticle, and E/click shelf interaction. Phones and tablets get drag-to-look plus an on-screen walk pad. The editor camera remains available as a secondary mode.
- **Walkable mall:** new projects start with two floors, four shops on each floor, four aisles per shop, and three individually addressable shelves per aisle. Shelving is modelled in code as supermarket bays — powder-coated steel uprights, four slotted decks, a coloured price rail on every front edge, and a solid back panel — behind aluminium-framed storefront glazing with automatic sliding shop doors. Shelves stay empty until an image is scheduled; a tiled marble PBR floor and an interior HDR environment carry the lighting. Shop, floor, aisle, and shelving-section controls add structured space while preserving shelf IDs.
- **Shelf posters:** every scheduled image becomes the same fixed 0.58 × 0.86 m framed poster, cropped centre-out to fill the frame, so a phone snapshot never towers over a shelf. Uploads are re-encoded to at most 1280 px and about 1.5 MB before they are stored.
- **Wall finishes:** twelve painted-in-code wallpapers — galaxy sunset, aurora night, Carrara marble, terrazzo confetti, loft brick, tropical leaf, neon grid, ocean glass, forest mist, raffia linen, candy stripes, and warm plaster. Click a wall in the 3D editor to pick that surface and finish only it: shop back walls, shop side walls, corridor bands, and the atrium end wall each keep their own finish. Choose **Every wall** to re-theme the whole mall in one click.
- **Floor finishes:** Carrara marble plus terrazzo, oak planks, travertine, slate tiles, and polished concrete. The chosen floor runs under the atrium and inside every shop, and marble keeps its photographed PBR texture set.
- **The outside world:** **Step outside** leaves the mall and puts you on the plaza in Finiș, Bihor, surrounded by the real village: every house is extruded from a surveyed outline in Microsoft's Global ML Building Footprints (ODbL), with wall heights, hipped roofs, and windows derived from the footprint, so the streets match the commune at 46.64694 N, 22.31556 E. Free CC0 GLB park trees, benches, and round hay bales from [3dassets.dev](https://3dassets.dev) fill the plaza, and the Crișul Negru, the Codru-Moma foothills, the hazy Apuseni ridge, the DJ 764 road, and the mall's stone-and-glass envelope with its illuminated sign complete the view. A glazed lift beside the entrance atrium serves every floor with the village and sunset in view. Walk the plaza and the street, then **Enter the mall** to go back inside. The sky, shadows and street lamps follow the same sunrise and sunset as the interior.
- **Date filter:** choosing a date filters the active displays and walks the camera to the first matching aisle. The display manager lists every match with a walk-to-shelf action, and each scheduled card has a map-pin jump.
- **Destination directory:** search and choose one clearly labelled floor/shop/aisle/shelf destination, then navigate there.
- **Date-based promotional displays:** upload JPG, PNG, or WEBP images (up to 10 MB), assign a shelf and inclusive start/optional end dates, preview another mall date, edit/reschedule, or delete. A shelf shows the active image for the selected date; overlapping schedules use the latest start date. Images are persisted in IndexedDB and schedules in local project storage. **Remove all shelf images** clears every schedule and image file in one step, including uploads that no longer have a schedule.
- **Project workflow:** local project create/open/rename/delete, editor navigation, shelf selection, undo/redo for mall-structure edits, and shelf duplication.
- **Date comparison:** compare active-display counts for two dates and switch the 3D scene to the comparison date without changing stored schedules.
- **Live assistant:** the chat panel streams replies token by token from any OpenAI-compatible chat endpoint. Paste an API key, base URL, and model in the panel settings; the key stays in this browser. It answers general questions as well as mall questions and can finish the whole mall or a single wall surface, change the floor, open the upload panel for a real shelf and date, walk to a shelf, preview a date, or add shops and floors. Without a key the built-in offline shelf shortcuts still run.
- **3D photo viewer:** click a scheduled photo on a shelf, or its thumbnail in the inspector, to lift it into a full 3D gallery frame. Drag to orbit all the way around — front, sides, the finished back with its hanging wire and printed studio label, above and below — scroll to zoom, switch straight to the back view, spin it, or reset. In first-person mode the centre reticle highlights a poster and a click or **E** opens it.
- **Your place is kept:** the last screen, project, camera mode, floor, selected shelf and exact first-person spot (or architectural orbit) are saved in this browser, so refreshing puts you back where you were instead of at the entrance.
- **Background music:** choose one local audio file (MP3, WAV, OGG, M4A or FLAC, up to 25 MB) from the music button in the viewport toolbar. Play, pause, loop and set the volume; the audio is stored in IndexedDB and the choice in local storage, so it is still there after a refresh. Browsers that block autoplay start it on the first tap.
- **Calm loading and recovery:** a short animated shopfront covers each load or refresh (reduced-motion visitors get a quick fade), missing shelf images fall back to a blank framed panel, and an unexpected error shows a recovery screen while the saved workspace stays intact.

## Controls

- Click **Start walking** or the 3D scene to capture the mouse; press **Esc** to release it.
- **W/A/S/D** move, mouse looks, **Shift** sprints, **Space** jumps, and **E** or click interacts with a shelf.
- On a touch device, drag anywhere on the 3D view to look and use the on-screen arrows to walk; tap a shelf to inspect it.
- Open the mall guide from the upper toolbar to search for a floor/shop/aisle/shelf destination. Use the date bar to preview schedules and its image controls to manage displays.
- In the 3D editor, click a wall to finish that surface; the inspector also lists every wall surface and the floors.
- Click **Step outside** in the toolbar to walk the plaza and village of Finiș; press **Esc** to release the mouse and **Enter the mall** to come back in.
- Select a date in the timeline to preview the mall’s scheduled display state for that date.

## Storage and limitations

Projects and schedule metadata are stored in this browser; image blobs are stored in IndexedDB. Clearing browser site data removes them. Photos uploaded through the local sharing server (`npm run share`, or `npm run dev -- --host`) are the exception: they live in `local-share/` on the host computer and are visible to every device on that network. The application does not currently have accounts, invitations, shared project storage, or real-time multi-user collaboration. The member display is a local-mode placeholder.

The seasonal introduction uses photo-based 360° panoramas rather than modeled scenery; the walkable mall editor remains 3D. The mall architecture, storefronts, supermarket shelving, and the glass lift are generated in code from real-world retail proportions rather than imported building models, so they read as a clean supermarket interior but are still stylised rather than photoreal. Realism comes from PBR materials — polished marble with clearcoat, physically based storefront glazing, brushed-metal framing, and brass inlays — an interior HDR environment, ACES tone mapping, soft PCSS shadows across the full mall, and warm per-shop ceiling lighting. There is no photogrammetry or scanned building mesh in the project. Outside, there is no photographed ground: the village is raised as 3D buildings from the commune's surveyed footprints. `src/data/finisBuildings.js` holds the real outlines from Microsoft's Global ML Building Footprints (ODbL) in metres around Finiș, and `src/three/finisVillage.jsx` extrudes walls and hipped roofs from them, so the houses stand where they really stand and the streets match the village. `npm run buildings:refresh` downloads the dataset again and regenerates that file. Each floor can be reached with the glass lift beside the entrance, which is glazed on all four sides so the village and the sunset stay visible on the way up.

The village props in `public/models/` are CC0 GLB models from [3dassets.dev](https://3dassets.dev): [Broadleaf Park Tree](https://3dassets.dev/assets/city-park-and-playground-park-tree-broadleaf-0d7e2fa1), [Conifer Park Tree](https://3dassets.dev/assets/city-park-and-playground-park-tree-conifer-f8c4d290), [Slatted Park Bench](https://3dassets.dev/assets/city-park-and-playground-park-bench-dfa5e953), and [Round Hay Bale](https://3dassets.dev/assets/farm-and-working-animals-hd-hay-bale-round-e1b0854b).

Marble flooring is a PBR texture set from [Poly Haven](https://polyhaven.com) (CC0), alongside the panorama HDRIs used by the introduction: [Marble 01](https://polyhaven.com/a/marble_01), [Flower Hillside HDRI](https://polyhaven.com/a/flower_hillside), [Mall Parking Lot HDRI](https://polyhaven.com/a/mall_parking_lot), [Autumn Park HDRI](https://polyhaven.com/a/autumn_park), [Snowy Park HDRI](https://polyhaven.com/a/snowy_park_01), [Royal Esplanade mall HDRI](https://polyhaven.com/a/royal_esplanade), and [Leadenhall Market HDRI](https://polyhaven.com/a/leadenhall_market).

The scene is designed to expand while remaining practical on desktop browsers; extremely large user-generated malls will still depend on the device’s rendering capacity.

Run `npm test` for schedule, mall-layout and finish checks, and `npm run build` for a production build.
