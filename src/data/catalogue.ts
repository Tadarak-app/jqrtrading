import imageIndexes from "./product-image-index.json";

export const MAIN_CATEGORIES = [
  "Home",
  "Office & Personal",
  "Phones & Tablets",
  "Drones & Gadgets Toys",
  "PC & Safety",
  "Audio & Headphones",
] as const;
export type MainCategory = (typeof MAIN_CATEGORIES)[number];

export type CatalogueListing = {
  id: string;
  name: string;
  category: MainCategory;
  subcategory: string;
  priceLabel: string;
  amountCents: number | null;
  description: string;
  image: string;
  source: string;
  issue?: string;
  groupKey: string;
};

// One record per catalogue card captured in the PDF. Re-running the seed uses these stable IDs.
const rows: Array<Omit<CatalogueListing, "id" | "amountCents" | "description" | "image"> & { amountCents?: number | null }> = [
  { name: "Amazon Echo", category: "Home", subcategory: "Home", priceLabel: "R2 199", amountCents: 219900, source: "Home", groupKey: "amazon-echo", issue: "The source PDF prints this price as ‘RR2 199’; formatted here as R2 199, please confirm." },
  { name: "Sony SRS XB10 EXTRA BASS", category: "Home", subcategory: "Home", priceLabel: "R2 999", amountCents: 299900, source: "Home", groupKey: "sony-srs-xb10" },
  { name: "HDCV HDMI Wireless Extender", category: "Home", subcategory: "Home", priceLabel: "R3 599", amountCents: 359900, source: "Home", groupKey: "hdcvt-extender" },
  { name: "Noyz Flat HDMI to HDMI Cable", category: "Home", subcategory: "Home", priceLabel: "R2 599", amountCents: 259900, source: "Home", groupKey: "noyz-hdmi" },
  { name: "Leef Bridge 3.0 32GB Flash Drive", category: "Home", subcategory: "Home", priceLabel: "R395", amountCents: 39500, source: "Home", groupKey: "leef-bridge" },
  { name: "Havit HV KB558CM Gaming Mouse", category: "Home", subcategory: "Home", priceLabel: "R499", amountCents: 49900, source: "Home", groupKey: "havit-kb558cm" },
  { name: "Adonit Wireless Qi Enabled Charging Pad", category: "Home", subcategory: "Home", priceLabel: "R699", amountCents: 69900, source: "Home", groupKey: "adonit-qi-pad" },
  { name: "Astrum Car Jump Starter Power Bank", category: "Home", subcategory: "Home", priceLabel: "R2 295", amountCents: 229500, source: "Home", groupKey: "astrum-jump-starter" },
  { name: "JBL E55 BT Wireless Headphones", category: "Home", subcategory: "Home", priceLabel: "R1 899", amountCents: 189900, source: "Home", groupKey: "jbl-e55" },
  { name: "Aukey EP B62 Magnetic Wireless Earbuds", category: "Home", subcategory: "Home", priceLabel: "R299", amountCents: 29900, source: "Home", groupKey: "aukey-ep-b62" },

  { name: "Wacom Intuos Photo", category: "Office & Personal", subcategory: "Drawing-Pads", priceLabel: "R2 699", amountCents: 269900, source: "office_and_personal.html", groupKey: "wacom-intuos-photo" },
  { name: "Bamboo Mini Stylus For iPad", category: "Office & Personal", subcategory: "Drawing Pens", priceLabel: "R219", amountCents: 21900, source: "office_and_personal.html", groupKey: "bamboo-mini-stylus" },
  { name: "Kensing Pocket Scan Business Card Scanner", category: "Office & Personal", subcategory: "Scanners", priceLabel: "R1 399", amountCents: 139900, source: "office_and_personal.html", groupKey: "kensing-pocket-scan" },
  { name: "PicKit Mobile Photo Printer", category: "Office & Personal", subcategory: "MobilePrinters", priceLabel: "R1 399", amountCents: 139900, source: "office_and_personal.html", groupKey: "pickit-printer" },
  { name: "Wacom Intuos Wireless Kit", category: "Office & Personal", subcategory: "Wacom", priceLabel: "R1 049", amountCents: 104900, source: "office_and_personal.html", groupKey: "wacom-wireless-kit" },
  { name: "Wacom Intuos Art Pen And Touch Tablet", category: "Office & Personal", subcategory: "Drawing Pads", priceLabel: "R4 999", amountCents: 499900, source: "office_and_personal.html", groupKey: "wacom-intuos-art" },
  { name: "Bamboo Stylus Standard Nibs", category: "Office & Personal", subcategory: "Drawing Pens", priceLabel: "R130", amountCents: 13000, source: "office_and_personal.html", groupKey: "bamboo-nibs" },
  { name: "Wacom Ntuos Draw", category: "Office & Personal", subcategory: "Drawing Pens", priceLabel: "R1 999", amountCents: 199900, source: "office_and_personal.html", groupKey: "wacom-ntuos-draw" },
  { name: "Livescribe Aegir Marlin Stylus Pen", category: "Office & Personal", subcategory: "Smart Pens", priceLabel: "R2 199", amountCents: 219900, source: "office_and_personal.html", groupKey: "livescribe-aegir" },
  { name: "Livescribe Wifi 8GB", category: "Office & Personal", subcategory: "Smart Pens", priceLabel: "R3 654", amountCents: 365400, source: "office_and_personal.html", groupKey: "livescribe-wifi" },

  { name: "AGNT Leopard", category: "Phones & Tablets", subcategory: "iPhone Covers", priceLabel: "R300", amountCents: 30000, source: "phones_and_tablets.html", groupKey: "agnt-leopard" },
  { name: "AGNT Zebra S9", category: "Phones & Tablets", subcategory: "Samsung Phone Covers", priceLabel: "R300", amountCents: 30000, source: "phones_and_tablets.html", groupKey: "agnt-zebra-s9" },
  { name: "Kensington Keyfolio iPad", category: "Phones & Tablets", subcategory: "Notebook Covers", priceLabel: "R1 499", amountCents: 149900, source: "phones_and_tablets.html", groupKey: "kensington-keyfolio" },
  { name: "THULE ATMOS X3 iPad AI", category: "Phones & Tablets", subcategory: "Tablets Covers", priceLabel: "R1 299", amountCents: 129900, source: "phones_and_tablets.html", groupKey: "thule-atmos-x3" },
  { name: "MacBook Pro Colored Skin", category: "Phones & Tablets", subcategory: "Macbooks Covers", priceLabel: "R649", amountCents: 64900, source: "phones_and_tablets.html", groupKey: "macbook-colored-skin" },
  { name: "Catalyst Airpod Waterproof Case", category: "Phones & Tablets", subcategory: "Water & Shock Proofs", priceLabel: "R499", amountCents: 49900, source: "phones_and_tablets.html", groupKey: "catalyst-airpod-case", issue: "The source page repeats this card; one duplicate card has an unrelated JBL image alt text." },
  { name: "Catalyst Airpod Waterproof Case", category: "Phones & Tablets", subcategory: "Water & Shock Proofs", priceLabel: "R499", amountCents: 49900, source: "phones_and_tablets.html", groupKey: "catalyst-airpod-case", issue: "Repeated source listing; grouped with the matching card." },
  { name: "Catalyst iPhone XR Impact Protection Cover", category: "Phones & Tablets", subcategory: "Water Proofs", priceLabel: "R799", amountCents: 79900, source: "phones_and_tablets.html", groupKey: "catalyst-iphone-xr" },
  { name: "Otter Box Cover iPhone6 Symmetry", category: "Phones & Tablets", subcategory: "Water Proofs", priceLabel: "R430", amountCents: 43000, source: "phones_and_tablets.html", groupKey: "otter-iphone6" },
  { name: "Otter Box Cover Samsung Galaxy", category: "Phones & Tablets", subcategory: "Water Proofs", priceLabel: "R500", amountCents: 50000, source: "phones_and_tablets.html", groupKey: "otter-samsung-galaxy" },

  { name: "Cheerson CX", category: "Drones & Gadgets Toys", subcategory: "Drones", priceLabel: "R1 899", amountCents: 189900, source: "drones_and_gadgets-toys.html", groupKey: "cheerson-cx" },
  { name: "DJI Tello Drone w/ Controller Bundle", category: "Drones & Gadgets Toys", subcategory: "Drones", priceLabel: "R2 699", amountCents: 269900, source: "drones_and_gadgets-toys.html", groupKey: "dji-tello-bundle" },
  { name: "Foda D13 Mini Quadcopter Drone", category: "Drones & Gadgets Toys", subcategory: "Drones", priceLabel: "R569", amountCents: 56900, source: "drones_and_gadgets-toys.html", groupKey: "foda-d13" },
  { name: "DJI Tello Drone", category: "Drones & Gadgets Toys", subcategory: "Drones", priceLabel: "R1 899", amountCents: 189900, source: "drones_and_gadgets-toys.html", groupKey: "dji-tello" },
  { name: "Lishi Toys L6055 2-in-1 Drone and Car", category: "Drones & Gadgets Toys", subcategory: "Drones", priceLabel: "R1 999", amountCents: 199900, source: "drones_and_gadgets-toys.html", groupKey: "lishi-l6055" },
  { name: "MakerBot Replicator Mini Compact", category: "Drones & Gadgets Toys", subcategory: "3D Printers", priceLabel: "R18 899", amountCents: 1889900, source: "drones_and_gadgets-toys.html", groupKey: "makerbot-replicator-mini" },
  { name: "3D Doodler Stand", category: "Drones & Gadgets Toys", subcategory: "3D Doodler", priceLabel: "R149", amountCents: 14900, source: "drones_and_gadgets-toys.html", groupKey: "3d-doodler-stand" },
  { name: "Volkano Matrix VR Headset", category: "Drones & Gadgets Toys", subcategory: "Wearable-Technology", priceLabel: "R149", amountCents: 14900, source: "drones_and_gadgets-toys.html", groupKey: "volkano-matrix-vr" },
  { name: "EZ ROBOT REVOLUTION KIT JD", category: "Drones & Gadgets Toys", subcategory: "Robotics", priceLabel: "R5 999", amountCents: 599900, source: "drones_and_gadgets-toys.html", groupKey: "ez-robot-kit" },
  { name: "Goboard 2.0 Overland Hoverboard", category: "Drones & Gadgets Toys", subcategory: "Hoverboards", priceLabel: "R5 499", amountCents: 549900, source: "drones_and_gadgets-toys.html", groupKey: "goboard-2" },
  { name: "NiteCore i4 Intelligent Battery Charger", category: "Drones & Gadgets Toys", subcategory: "Batteries", priceLabel: "R429", amountCents: 42900, source: "drones_and_gadgets-toys.html", groupKey: "nitecore-i4" },
  { name: "Phero Star Wars R2-Q5 Droid", category: "Drones & Gadgets Toys", subcategory: "Bluetooth", priceLabel: "R2 999", amountCents: 299900, source: "drones_and_gadgets-toys.html", groupKey: "phero-r2q5" },
  { name: "Fox Racing Truck", category: "Drones & Gadgets Toys", subcategory: "Control Cars", priceLabel: "R199", amountCents: 19900, source: "drones_and_gadgets-toys.html", groupKey: "fox-racing-truck" },
  { name: "NINCO AIR GLIDER AEROBATIC", category: "Drones & Gadgets Toys", subcategory: "Control Planes", priceLabel: "R219", amountCents: 21900, source: "drones_and_gadgets-toys.html", groupKey: "ninco-air-glider" },
  { name: "DJI Mavic 2 Enterprise Dual Thermal Drone", category: "Drones & Gadgets Toys", subcategory: "Quadcopters", priceLabel: "R47 999", amountCents: 4799900, source: "drones_and_gadgets-toys.html", groupKey: "dji-mavic2-enterprise" },
  { name: "Huawei E8377s 153 150Mbps Car Wifi Wireless", category: "Drones & Gadgets Toys", subcategory: "Bluetooth Gadgets", priceLabel: "R800", amountCents: 80000, source: "drones_and_gadgets-toys.html", groupKey: "huawei-e8377s" },
  { name: "Transcend DrivePro 230 Dash Cam", category: "Drones & Gadgets Toys", subcategory: "Charging Gadgets", priceLabel: "R1 999", amountCents: 199900, source: "drones_and_gadgets-toys.html", groupKey: "transcend-drivepro-230" },
  { name: "Lukas LK 5900 Duo Dash Cam", category: "Drones & Gadgets Toys", subcategory: "Dash Cameras", priceLabel: "R330", amountCents: 33000, source: "drones_and_gadgets-toys.html", groupKey: "lukas-lk5900" },
  { name: "Roadmate P100i GPS", category: "Drones & Gadgets Toys", subcategory: "GPS and Log books", priceLabel: "R999", amountCents: 99900, source: "drones_and_gadgets-toys.html", groupKey: "roadmate-p100i" },
  { name: "Adonit Auto Clamping Wireless Car Charger", category: "Drones & Gadgets Toys", subcategory: "GPS Phone Tablet", priceLabel: "R999", amountCents: 99900, source: "drones_and_gadgets-toys.html", groupKey: "adonit-auto-car-charger" },

  { name: "Noyz Flat HDMI to HDMI Cable", category: "PC & Safety", subcategory: "Charging Cables", priceLabel: "R133", amountCents: 13300, source: "computers_and_safety.html", groupKey: "noyz-hdmi" },
  { name: "Havit HV KB558CM Gaming Mouse", category: "PC & Safety", subcategory: "Copmuter Accessories", priceLabel: "R499", amountCents: 49900, source: "computers_and_safety.html", groupKey: "havit-kb558cm" },
  { name: "SanDisk Cruzer Glide CZ60 128GB", category: "PC & Safety", subcategory: "USB & SD Cards", priceLabel: "R699", amountCents: 69900, source: "computers_and_safety.html", groupKey: "sandisk-cruzer-128" },
  { name: "Sandisk Ultra Dual Drive", category: "PC & Safety", subcategory: "USB & SD Cards", priceLabel: "R499", amountCents: 49900, source: "computers_and_safety.html", groupKey: "sandisk-ultra-dual" },
  { name: "TP Link 300N UB WiFi", category: "PC & Safety", subcategory: "WiFi Routers", priceLabel: "R229", amountCents: 22900, source: "computers_and_safety.html", groupKey: "tp-link-300n" },
  { name: "Fibaro Motion Sensor Homekit", category: "PC & Safety", subcategory: "CCTV Cameras", priceLabel: "R1 699", amountCents: 169900, source: "computers_and_safety.html", groupKey: "fibaro-motion" },
  { name: "Volkano Kids Find Me", category: "PC & Safety", subcategory: "Emergency Lighting", priceLabel: "R4 999", amountCents: 499900, source: "computers_and_safety.html", groupKey: "volkano-kids-find-me", issue: "A matching-looking item appears again in the audio/headphones listing under a longer title." },
  { name: "Sabre Spitfire Pepper Spray", category: "PC & Safety", subcategory: "Self Defense Gadgets", priceLabel: "R339", amountCents: 33900, source: "computers_and_safety.html", groupKey: "sabre-spitfire" },
  { name: "Hiplok Z Lok Armoured Reusable Tie Lock", category: "PC & Safety", subcategory: "Locking Gadgets", priceLabel: "R349", amountCents: 34900, source: "computers_and_safety.html", groupKey: "hiplok-z-lok" },

  { name: "Prolink Black Audio", category: "Audio & Headphones", subcategory: "Audio Cables", priceLabel: "R79", amountCents: 7900, source: "audio-visual_and_headphones.html", groupKey: "prolink-black-audio" },
  { name: "JBL Boombox Bluetooth", category: "Audio & Headphones", subcategory: "Bluetooth Speakers", priceLabel: "R6 999", amountCents: 699900, source: "audio-visual_and_headphones.html", groupKey: "jbl-boombox" },
  { name: "Sony SRS XB10 EXTRA BASS", category: "Audio & Headphones", subcategory: "Sony Bluetooth Speakers", priceLabel: "R899", amountCents: 89900, source: "audio-visual_and_headphones.html", groupKey: "sony-srs-xb10" },
  { name: "Xiaomi MiBox SUl tra HD4K Streaming", category: "Audio & Headphones", subcategory: "Media Players", priceLabel: "R1 499", amountCents: 149900, source: "audio-visual_and_headphones.html", groupKey: "xiaomi-mibox" },
  { name: "M39 MINI HIFI CD RECEIVER", category: "Audio & Headphones", subcategory: "Music Centres", priceLabel: "R3 899", amountCents: 389900, source: "audio-visual_and_headphones.html", groupKey: "m39-mini-hifi" },
  { name: "Havit HV H2239D", category: "Audio & Headphones", subcategory: "Gaming Headphonnes", priceLabel: "R349", amountCents: 34900, source: "audio-visual_and_headphones.html", groupKey: "havit-h2239d" },
  { name: "JBL E55 BT Wireless", category: "Audio & Headphones", subcategory: "InEar Headphones", priceLabel: "R1 899", amountCents: 189900, source: "audio-visual_and_headphones.html", groupKey: "jbl-e55" },
  { name: "Volkano Boom Headset", category: "Audio & Headphones", subcategory: "Over Ear Headphones", priceLabel: "R300", amountCents: 30000, source: "audio-visual_and_headphones.html", groupKey: "volkano-boom-headset" },
  { name: "Vi AI Personal Trainer", category: "Audio & Headphones", subcategory: "Sports & Fitness", priceLabel: "R2 999", amountCents: 299900, source: "audio-visual_and_headphones.html", groupKey: "vi-ai-trainer" },
  { name: "JBL LIVE 500BT Wireless Headphones", category: "Audio & Headphones", subcategory: "Wireless Headphones", priceLabel: "R2 699", amountCents: 269900, source: "audio-visual_and_headphones.html", groupKey: "jbl-live-500bt" },

  { name: "Havit HV KB558CM Gaming Mouse", category: "Audio & Headphones", subcategory: "Keyboards, Mice & Accessories", priceLabel: "R499", amountCents: 49900, source: "headphones_and_earphones.html", groupKey: "havit-kb558cm" },
  { name: "SanDisk Cruzer Glide CZ60 128GB", category: "Audio & Headphones", subcategory: "USB And Memory Cards", priceLabel: "R699", amountCents: 69900, source: "headphones_and_earphones.html", groupKey: "sandisk-cruzer-128" },
  { name: "Sandisk Ultra Dual Drive", category: "Audio & Headphones", subcategory: "USB And Memory Cards", priceLabel: "R499", amountCents: 49900, source: "headphones_and_earphones.html", groupKey: "sandisk-ultra-dual" },
  { name: "Volkano Kids Find Me Series Children GPS Tracking Watch", category: "Audio & Headphones", subcategory: "Emergency Lighting Gadgets", priceLabel: "R4 999", amountCents: 499900, source: "headphones_and_earphones.html", groupKey: "volkano-kids-watch", issue: "The source catalogue labels this as both an emergency-lighting gadget and a children GPS tracking watch; confirm item/category before promotion." },
];

export const catalogue: CatalogueListing[] = rows.map((row, index) => ({
  ...row,
  id: `jqr-${String(index + 1).padStart(3, "0")}`,
  amountCents: row.amountCents ?? null,
  description: "Details to be confirmed by store admin.",
  image: `/products/pdfimg-${String(imageIndexes[index]).padStart(3, "0")}.png`,
}));

export type FeatureSlide = {
  title: string;
  priceLabel: string;
  description: string;
  image: string;
  source: string;
};

const rawFeatures: Omit<FeatureSlide, "image">[] = [
  { title: "Sony SRS-XB10 Bluetooth Speakers", priceLabel: "R899.00", description: "From vintage style to seamless strut our audiovisual section has just what you need to suit your groove. The source describes Bluetooth speakers, vinyl record players, studio equipment, media players and more.", source: "Home feature slide; original site photo unavailable in the capture." },
  { title: "Zeiss VR One Plus VR Headset", priceLabel: "R1 999", description: "The source feature copy describes four main categories: Audio Visual, Headphones, Computers and Office & Professional.", source: "Home feature slide." },
  { title: "SanDisk Ultra", priceLabel: "from R299", description: "SanDisk Ultra Mobile MicroSDXC with SD Adapter (64 GB).", source: "Home feature slide; feature listing price is ‘from R299’." },
  { title: "Game Accessory Combo", priceLabel: "from R799", description: "Source feature copy refers to keyboard technologies and accessories.", source: "Home feature slide; category promotion, not a confirmed SKU." },
  { title: "Headphones", priceLabel: "from R479", description: "Source feature copy describes a range of in-ear, over-ear and professional studio headphones.", source: "Home feature slide; category promotion, not a confirmed SKU." },
  { title: "Keyboards, Mice & Accessories", priceLabel: "from R400", description: "Source feature copy refers to keyboards and accessories.", source: "Home feature slide; category promotion, not a confirmed SKU." },
  { title: "HDCVT HDMI Wireless Extender", priceLabel: "Price not shown", description: "Source feature copy refers to computer accessories, USB drives, Wi-Fi keyboards, cable management and routers.", source: "Home feature slide; price not shown here." },
];
export const featureSlides: FeatureSlide[] = rawFeatures.map((feature, index) => ({
  ...feature,
  image: index === 0 ? catalogue[1].image : `/products/pdfimg-${String(imageIndexes[73 + index - 1]).padStart(3, "0")}.png`,
}));

export const catalogueEntryCount = catalogue.length;
