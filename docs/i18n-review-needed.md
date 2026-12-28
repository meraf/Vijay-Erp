# Translations to check with a native speaker
- Unit names (migration 0300): om "Cittuu" (piece), "Hidhaa" (bundle); am "ቁራጭ" (piece), "እስር" (bundle). Trade usage may differ.
- Chapter 4, all `om` strings in `offline.json` and `sync.json`: written without native review; check wording and verb forms.
- `offline.headOffice.synced`: am "የዋናው መሥሪያ ቤት መረጃ ወቅታዊ ነው", om "Waajjirri muummee odeeffannoo haaraa qaba" (the sense is "nothing left to send").
- `sync.title` (Outbox): am "የመላኪያ ሳጥን", om "Saanduqa ergaa": no settled term.
- `sync.actions.clearCache`: am "መሸጎጫውን አጽዳ", om "Kuusaa yeroo qulqulleessi": technical term.
- `sync.actions.*` am: buttons use the masculine imperative while sentences use the polite form; confirm that is wanted.
- `sync.actions.cancel`: om "Dhiisi".
- Chapter 5, all `om` strings in `pdf.json` and `reports.json`: written without native review.
- `pdf.copy.*`: hi "ड्राइवर प्रति" / "कार्यालय प्रति", am "የአሽከርካሪ ቅጂ" / "የቢሮ ቅጂ". Printed on every two-copy document, so check first.
- `pdf.watermark.duplicate`: hi "दूसरी प्रति", am "ተጨማሪ ቅጂ", om "GARAGALCHA LAMMAFFAA".
- `pdf.watermark.reprint`: am "በድጋሚ የታተመ", om "IRRA DEEBIIN MAXXANFAME".
- `pdf.selftest.hold`: hi "रोका गया", am "ታግዷል", om "Qabameera": Chapter 8 must reuse the agreed QC term.
- Ch6 `inventory.errors.scrap_requires_weighbridge`, `inventory.errors.dispatch_blocked`: "weighbridge" is hi "वेब्रिज" (loanword), am "የተሽከርካሪ ሚዛን", om "madaallii konkolaataa"; confirm trade usage.
- Ch6 `inventory.kinds.*`: am "ዕቃ ማስወጣት" (dispatch), om "Erguu"; om "Meeshaa fudhachuu" (goods receipt); am "የመዝገብ መሻር" and om "Galmee deebisuu" (reversal); om "Sirreeffama" (adjustment).
- Ch6 `inventory.types`: am "ጥራጊ ብረት" and om "Sibiila kosii" (scrap metal); om "Meeshaa ka'umsaa" (raw material); am "ፍጆታ ዕቃ", om "Meeshaa itti fayyadamamu" (consumable).
- Ch6 `inventory.reports.lotRegister.title`: "lot" is hi "लॉट", am "ሎት", om "lootii"; check against what the plant says.
- Ch6 `inventory.stockStatus.low` om "Xiqqaateera", `reports.col.snapshot` am "በስርዓቱ ውስጥ ያለ መጠን", om "Hanga sirna keessa jiru".
- Ch6 `stock_counts.status.draft`: om "Barreeffama duraa", am "ረቂቅ"; `status.approved` om "Raggaasifameera".
- Ch6 `stock_reasons.process_loss`: hi "प्रक्रिया में क्षय", am "የሂደት ብክነት", om "Balleessaa adeemsaa" (rust, scale and cutting waste); `damage` om "Meeshaa miidhame"; `loss_theft` om "Dhabamuu ykn hannaa".
- Ch7 `batches.*`, `labels.*`, `trace.*` terms: batch (am "ባች", om "baachii" are loan words; om alternative "gartuu oomishaa"), heat number (am "ሂት ቁጥር", om "lakkoofsa hiitii"), bundle (am "እስር", om "hidhaa").
- Ch7 `batches.status.released` hi "भेजने हेतु जारी", am "ለመላክ የተለቀቀ", om "Erguuf gadi lakkifame"; `status.on_hold` om "Qabameera"; `status.awaiting_qc` om "Qorannoo qulqullinaa eegaa jira".
- Ch7 `batches.reports.yield.title` / `reports.col.yieldPercent`: hi "उपज", am "የምርት ውጤታማነት", om "Bu'aa oomishaa"; `reports.col.lossKg` om "Balleessaa".
- Ch7 `batches.settings.*` om uses "Qindaa'ina" for Settings; check against the term used in the Chapter 1 shell.
- Ch7 `trace.sources.weighbridge_transaction` am "የተሽከርካሪ ሚዛን ሪፖርት", om "Gabaasa madaallii konkolaataa"; `trace.nodes.dispatch` am "ዕቃ ማስወጣት", om "Erguu".
- Ch7 `labels.zplNote`: the sentence names Hindi and Amharic as the scripts a ZPL printer cannot draw; check wording in all three languages.

- Ch11 `weighbridge.*` hi: "फेरा" for one vehicle visit and "कैप्चर करें" (loan word) for the Capture button; check against what the gate staff say. am: "ጉዞ" for visit, "የተሽከርካሪ ሚዛን" for weighbridge, "ፎቶ አንሳ" for Capture. om: "imala" for visit, "Suuraa kaasi" for Capture.
- Ch11 `weighbridge.type.*` om "Bituu / Gurguruu", `weighbridge.kind.*` om "Seenuu / Ba'uu"; `weighbridge.nav.console` om "To'annoo balbalaa" (gate control panel) and `nav.onSite` om "Bakka hojii keessa" (at the workplace): the Chapter 1 shell may already use other words for these.
- Ch11 `weighbridge.weight.tare` am "የባዶ ተሽከርካሪ ክብደት" (empty-vehicle weight), om "Ulfaatina duwwaa", hi "टेयर वज़न": check what the Indian and Ethiopian weighbridge slips call it.
- Ch11 `weighbridge.settings.plateThresholdHelp` (all languages): the sentence explains a share of differing characters; check it is understandable to a supervisor.
- Ch11 `weighbridge.flags.*` and `errors.*` om use "fi" and "kan" forms; native review of the longer sentences (`errors.allocation_mismatch`, `errors.party_type_mismatch`, `hints.arrival`) is advised.
- Ch11 `vehicles.types.*` om "Konkolaataa fe'umsaa" (truck), "Tippera", "Tiraayleraa": loan words in Qubee; am "ገልባጭ" (tipper), "ተጎታች" (trailer).

- Step 01a `common.actions.approve` om "Raggaasisi", `reject` om "Didi", `archive` om "Kuusi", `undo` om "Duubatti deebisi", `reset` om "Akka jalqabaatti deebisi": native review advised; the Oromiffa UI verbs for approval, archive and undo are not settled.
- Step 01a `common.states.enabled` / `disabled` om "Eeyyamame" / "Dhoorkame" (allowed / blocked), `states.draft` om "Qophii duraa", `states.online` / `offline` om loan words "Onlaayinii" / "Oflaayinii".
- Step 01a `common.table.sortAscending` / `sortDescending` om "Ol-ba'aan" / "Gad-bu'aan" and am "በትንሽ ወደ ትልቅ" / "በትልቅ ወደ ትንሽ": check against what office staff say.
- Step 01a `common.validation.decimalPlaces` om, `tooShort` / `tooLong` om use "qubee" (letter) with no plural change; `common.time.*Ago` hi uses the same form for one and other.
- Step 01a `shell.productName` hi "विजय रीबार ERP", am "ቪጃይ ሪባር ERP": confirm the spelling the client wants for its name in Devanagari and Ethiopic. `shell.tagline` uses "सरिया" (hi) for reinforcing bars.
- Step 01a `errors.unauthorized` om "seenaa" (please enter again): check the polite plural imperative.

- Step 01c `ui.overlay.close` / `ui.toast.dismiss` om both "Cufi" (close) and "Dhiisi" (let go); `ui.confirm.title` om "Mirkanaa'aadhaa?" (are you sure): check the polite form. am `ui.toast.region` "ማሳወቂያዎች" (notifications).
- Step 01c `gallery.*` (developer page only, not shown to plant staff): om `sections.buttons` "Buttonoota" and `sections.overlays` "Fuulota irra bantan" are descriptive or loan words; hi/am/om `intro` repeat "px" as in English.
- Step 01c glossary: raw material om "meeshaa jalqabaa" (first material, not "raw"); yield strength am "የፍሰት ጥንካሬ" and om "cimina yield" (no settled term, hi uses "यील्ड"); elongation am "ርዝመት መጨመር" and om "dheeraachuu"; override am "በልዩ ፈቃድ ማለፍ" and om "hayyama addaatiin darbuu"; furnace om "foornoo" (loan word); yard om "oodda" (compound); piece (count) om "tokkoo"; allowance om "dabalata mindaa" (salary addition); calibration om "safartuu sirreessuu"; tolerance om "hanga hayyamame" (allowed amount); fingerprint om "mallattoo quba"; rebar om "sibiila cimsaa (rebar)"; leave om "boqonnaa" (rest); late om "turtee". Check each with the plant's own staff.
- Step 02 `errors.account_locked` / `errors.account_disabled` om: "herregni" for a sign-in account (also means accounting/ledger in Oromiffa); a native speaker should confirm or prefer "akaawuntii". `errors.password_*` om "arfii" (letter) is used for "character"; `baayitii` (byte) is a loan word. `errors.password_*` am uses "ቁምፊዎች" (characters) and "ባይት" (byte); hi "अक्षर" for characters.
- Step 02 `docs/i18n-glossary.md` role names are stored in the database `roles.names` (not in message files); see `src/modules/auth/lib/roles.ts`: om "Hordoftuu" (supervisor), "Eegduu Mana Kuusaa" (store keeper), "Oparetara Mizaana Konkolaataa" (weighbridge operator) and am "የድልድይ ሚዛን ኦፕሬተር" need a factory-floor review.
- Step 03 `auth.*`: om "Herrega koo" (my account) uses "herrega" for a sign-in account, as in Step 02; "Gahee" (role) is used for both singular and plural; hi "साइन-इन"/"साइन-आउट" kept as the common loan words; am "ውጣ" for sign out. `roles.*` descriptions and `permissions.*` labels (about 80 short factory phrases) were written in one pass: a native reviewer should read `messages/{hi,am,om}/permissions.json` once, especially the camera, OCR, payroll and attendance groups.
- Step 05 `ui.*` (table, pagination, filter, stepper, imageViewer, dropzone): om "Kolaamota" (columns, loan word), "Calleessitoota" (filters), "Garagalchi" (copy), "Bifa fuula" (theme), "Kutaa sa'aatii" (time zone), `imageViewer.hint` om; am "የሰዓት ሰቅ" (time zone), "የመልክ ገጽታ" (theme); hi "थीम" kept as the common loan word. Check each with the plant's own staff.
- 'layout' namespace added (shell navigation, user menu)

## Step 08
- `users.status.inactive` am "የታገደ" (blocked) and om "Dhaabbateera" for "deactivated": confirm preferred wording with a native speaker.
- `matrix.changes` om uses the same form for one and many.
- Oromiffa/Amharic phrasing of `users.secret.*` and `roles.matrix.adminFixed` is a best effort; please have a native reader check.
- `audit` namespace (Step 09): "record fingerprint" (hash) and "chain breaks" wording in `audit.verify.brokenBody` for am and om; "tampered with" in the verify banner (all three non-English languages). Please have a native reader confirm.
- notifications / audit.actionNames: "gate pass verified" (am `የመውጫ ፈቃድ`, om `Ragaan karaa baasu`), "scrap receipt" (am `የቁርጥራጭ ብረት ደረሰኝ`, om `Simannaan sibiila cabaa`), "forced sign out" (om `dirqamaan baasameera`), severity "critical" (am `አስቸኳይ`, om `Ariifachiisaa`). Please have a native speaker confirm.
- `settings` namespace (Step 11): all of it is best effort for am and om, in particular `items.*_description` for weighbridge plate tolerance, allocation tolerance and block-close rules, `errors.permission_denied` (om), `groups.localization` ("Afaanii fi naannoo" / "ቋንቋና ክልል"), and the paper option "Letter" (am `ሌተር`, om `Leetarii`).

- company: 'footer' (hi: पाद, am: ግርጌ, om: gara jalaa) and 'stamp' (am: ማህተም, om: chaappaa) - confirm with the client's print vocabulary.

## Step 14 (masterdata)
- `masterdata.itemTypes.consumable` (hi उपभोग्य सामग्री, am ፍጆታ ዕቃ, om meeshaa fayyadamaa): please confirm the factory term.
- `masterdata.itemTypes.scrap` (am ቆሻሻ ብረት, om sibiila kudhaamaa) and `csv.columns.scrap_grade`.
- `masterdata.csv.columns.tax_ids` (om lakkoofsa eenyummaa gibiraa): confirm the term used on Ethiopian and Indian tax papers.
- `masterdata.errors.item_has_stock`, `item_in_use`: Oromiffa and Amharic sentence wording.

## Step 15 (master data screens)
- am/om: "Tokkoo"/"አሃድ" for "unit" and "Lakkoofsa jijjiirraa"/"ሬሾ" for the conversion factor; check with the plant.
- om: "Meeshaalee"/"Meeshaa" for "item(s)" (glossary uses it only for materials); "Baachii" for batch kept from the glossary.
- hi/am/om: "Switch off/on" rendered as बंद/चालू, ዝጋ/አንቃ, Cufi/Bani for deactivating a record.
- am: "ሪባር" is used for rebar specification next to the existing "የግንባታ ብረት" (construction steel); confirm the term the client prefers.

- Step 16 `setup`/`numbering` (om): "lakkaawwii" (counter), "durkaa" (prefix), "Dhaabbataan gaarii dha" (button "Defaults are fine") need a native-speaker check.
- Step 16 (am): "ቆጣሪ" (counter part of a number format) and "ነባሪ" (default) are used consistently; confirm preferred factory wording.

## Step 17 (offline UI, pwa)
- `pwa.install.iosStep2` (hi/am/om): the quoted menu name "Add to Home Screen" must match the wording of the phone's own language; check on a real iPhone.
- `sync.edit.*` (am): "አስተካክለህ" follows the existing masculine form in `sync.actions.edit`; decide whether to switch the namespace to the polite plural.
- `offline.chip.label` (om): "wal simsiisaa" for "sync" matches the existing Oromiffa wording in `offline.headOffice.*`.

## Step 20 (report viewer, PDF self-test)
- `reports.viewer.*`, `reports.filters.*`, `print.selftest.*` in hi/am/om: natural phrasing written without a native-speaker review; please check "saved filters" (सहेजे गए फ़िल्टर / የተቀመጡ ማጣሪያዎች / Calleewwan kuufaman) and "self-test" (स्व-परीक्षण / ራስ-ሙከራ / Qoranno ofiin).
- The ID filters (`itemId`, `partyId`, `batchId`, ...) are plain ID fields; the glossary has no entry for "ID" in am/om (used መለያ / Eenyummaa).

## Step 22 (inventory screens, namespace `inv`)
- All `inv.*` strings in hi/am/om are written without a native-speaker review. Please check: "blind count" (ब्लाइंड गणना / ድብቅ ቆጠራ / Lakkaa'insa dhoksaa), "reverse a movement" (उलटें / ሻር / Deebisi), "muted rule" (म्यूट / ተዘግቷል / Cuqqaalame) and the role names in `inv.alerts.roles` (store keeper = ንብረት ክፍል ሠራተኛ / Kuusaa eegaa).
- `inv.stock.attention` uses a plain "Low: n · Out of stock: n" layout instead of plural sentences, to avoid broken grammar in am/om.

## Step 25 (bat namespace)
- hi/am/om: "heat number" (हीट नंबर / የሂት ቁጥር / lakkoofsa hiitii) and "rolling reference" are transliterated; confirm with plant staff.
- om: `trace.tabFlow` uses "Imala" (journey) for "flow"; `trace.collapse` "Walitti qabi". Please review.

- quality.json (step 27): "template" (टेम्पलेट / ቅጽ / foormii), "release with deviation", "separate entering and approving" - confirm wording with the QC Manager. Setting group label `quality` must exist in settings messages.
- quality.cert.* (hi, am, om): "heat number" (हीट नंबर / የሂት ቁጥር / lakkoofsa heat), "rolling batch" and "verdict" wording; please have a plant engineer check.
- qc: "supersede / superseded" (am የተተካ, om bakka bu'ame) and "revoke" (am ሻር, om haqi) need a native check for certificate wording; "raggaasisa" as the Approvals menu label.

- Step 33: confirm with plant staff "workstation" (am የሥራ ጣቢያ, om buufata hojii) and om "Gate cabin" (kutaa karraa).
- Step 50 (hi/am/om): 'evidence integrity', 'fingerprint (hash)' and 'issued' wording in wb_report / wb_history needs a native-speaker check.

## Step 51 (attendance)
- om: "Hojii dabalataa" (overtime), "Boqonnaa hayyamaa" (leave), "Gabatee jijjiirraa" (shift sheet) need a native check.
- am: "የምሕረት ጊዜ" (grace time) and "ማጠጋጊያ" (rounding) need a factory-floor check.

## Step 54 (device gateway)
- om "karra meeshaa" and am "ጌትዌይ" for device gateway; hi "पेयर" for pairing: need a native check.

## B14 (help, tour, notification preferences)
Native speakers should read `help.json`, `tour.json` and `notifications.json > preferences` in hi, am and om, especially: quiet hours, pop-up, first-login tour, outbox, scale display, traceability.
