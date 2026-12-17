# Meehl Ship & Receive Station: setup

Live at https://meehl-pack.meehlsolutions.workers.dev (Pack and ship) and /receive (Receiving).
Files are in `Downloads\meehl-pack`. The old live version is saved as `_worker.before-station.js`.

## 1. Deploy the new code (2 minutes)
1. Cloudflare dashboard > Workers & Pages > **meehl-pack** > **Edit code**.
2. Click in `worker.js`, Ctrl+A, then paste all of `Downloads\meehl-pack\_worker.js`. Click **Deploy**.
3. Rolling back means pasting `_worker.before-station.js` the same way.

## 2. Shared storage (history, taught barcodes, daily totals, box sizes)
1. Cloudflare > Storage & Databases > **KV** > Create namespace, name it `meehl-pack-kv`.
2. Workers & Pages > meehl-pack > Settings > **Bindings** > Add > KV namespace. Variable name `PACK_KV`, choose `meehl-pack-kv`. Save.
Without this everything still works, but history and taught barcodes stay on each computer.

## 3. Botnia auto-Unlimited timer
meehl-pack > Settings > **Trigger events** > Add > Cron trigger > `*/2 * * * *` (every 2 minutes). Save.
Any tracked `BOT-` variant that hits 0 goes back to Unlimited so customers can backorder.

## 4. Printers (two printers: 2.25 x 1.5 item labels, 4 x 6 shipping labels)
QZ Tray sends each label to the right printer with no print dialog.
1. On the shipping PC, install QZ Tray from https://qz.io/download and start it.
2. Copy `Downloads\meehl-pack\qz-tray\override.crt` into `C:\Program Files\QZ Tray\`, then restart QZ Tray (tray icon > Exit, start it again). This makes QZ trust the station, so there is no "Allow?" popup on every print.
3. In Cloudflare > meehl-pack > Settings > Variables and Secrets, add two **Secrets**:
   - `QZ_CERT` = the whole text of `qz-tray\override.crt`
   - `QZ_PRIVATE_KEY` = the whole text of `qz-tray\qz-private-key.pem`
   Keep `qz-private-key.pem` private. Don't email it.
4. In Windows printer settings, set the small printer's paper to 2.25 x 1.5 in and the big one to 4 x 6 in.
5. Open the station, click **⚙** (top right):
   - Printing: **QZ Tray**. Pick the item label printer and the 4x6 printer.
   - Label roll: 2.25 x 1.5. Resolution: 203 dpi (or 300 if the printer says so).
   - Click **Print a test item label**, then **Save**.

No QZ Tray? "Browser print dialog" still works. A Chrome shortcut with `--kiosk-printing` skips the dialog but always uses the Windows default printer, so it only suits one printer.

## 5. USB scale
Plug it in. Open ⚙ > **Connect USB scale**, then pick it once (Chrome or Edge). After that it reconnects by itself and the weight shows in the header.

## 6. Each person
⚙ > Your name. It goes on receiving history and the labels log.

## 7. Box sizes
In any order's "Ship it" card, click **Edit boxes**. These are starting guesses, so please check them:
Trickler box 12x12x6, FX-123 box 12x15x10, Kit/small 8x8x6, 12x6x8, Flat mailer 16.5x10x2.
"Auto-pick for SKUs" chooses the box when the order has that SKU.

---

## How a shipment goes (Pack page)
1. Click an order in **To ship** on the left (oldest first, pre-orders hidden, held orders at the bottom), or scan the packing slip.
2. Scan each item. The scanner works anywhere on the page. Wrong items buzz red.
3. Put the box on the scale. The weight fills in by itself. Pick the box size.
4. **Get rates** (F6). The order's own service is preselected; the cheapest is marked.
5. Click the green **Buy label $X.XX** button. Only that click spends money. The label prints on the 4x6.
6. Reprint or Void (two clicks) are right there. **Next order** clears the screen.

Keys: F3 Identify, F4 Receiving, F6 Get rates, F9 refresh orders, Esc clear the order.
Identify: scan anything to see what it is, then **Print item label**.

## How receiving goes (/receive)
Scan each unit (or search by name), type the PO note, press **F2 Receive all**. Store stock updates and one label per unit prints.
Unlimited items (like sold-out Botnia) switch to a tracked count when "Switch to count" is ticked.
