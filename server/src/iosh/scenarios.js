import { randomInt, randomUUID } from "node:crypto";
// Each case describes a practice setting. No learner registration data is read.
const sets = [
  {
    places: [
      "Hotel kitchen",
      "Hospital catering",
      "School canteen",
      "Bakery kitchen",
      "Restaurant kitchen",
      "Conference centre kitchen",
    ],
    task: "Preparing meals, moving ingredients, cleaning equipment and serving food",
    rows: [
      "Hot steam escapes when a cook opens the combination oven after a cooking cycle.|Cooks unloading trays and assistants passing behind the oven door.|Steam can scald the face and forearms. Dropping a tray can burn feet and legs.|Staff wear dry oven gloves and stand to one side when releasing the door catch.|3 4 12|Service the steam vent. Mark a clear standing zone and test the staged door release before use.|1 4 4|Head chef to witness the release test and record the result in the kitchen log.|Before the next cooking cycle. Check the vent at the start of each shift.",
      "Water from the rinse sink collects on the route between the wash station and serving counter.|Kitchen porters pushing trolleys and servers returning with used dishes.|A slip can lead to a wrist fracture or a head injury against the steel counter.|Porters use a squeegee after each wash cycle and place a warning sign beside the spill.|4 3 12|Close the wet route, replace the split waste hose and fit a splash guard. Test for leaks under full flow.|1 3 3|Maintenance lead to repair the hose. Shift supervisor to check that the floor stays dry.|Close the route immediately. Reopen only after a successful leak test.",
      "Bags of flour weighing 25 kg are lifted from the floor and tipped into a high mixer hopper.|Store assistants unloading deliveries and bakers charging the mixer.|Repeated bending and twisting under load can cause lower back strain or a shoulder injury.|A trolley moves the bags from stores. Two people lift full bags onto the preparation bench.|3 3 9|Order smaller packs and use a height adjustable trolley to bring the load level with the hopper.|1 3 3|Purchasing lead to change pack size and the bakery supervisor to observe the first lift.|Before the next flour delivery. Check the handling method every week.",
      "Concentrated oven cleaner can splash when staff decant it into a spray bottle.|Cleaners mixing the product and cooks returning to the cleaning station.|Alkaline liquid can burn skin and cause permanent eye damage if it splashes above the bottle.|Labelled containers are kept in a locked cupboard. Cleaners use gloves and splash goggles.|3 4 12|Replace open pouring with a closed dosing pump. Check the eyewash and train staff to deal with leaks.|1 4 4|Cleaning supervisor to demonstrate the pump and check each cleaner can operate it safely.|Stop open pouring now. Complete training before the next deep clean.",
      "Loose power cable on the counter mixer passes close to the wet sink surround.|Cooks operating the mixer and porters wiping down the counter.|Water reaching damaged insulation can cause electric shock, burns or cardiac arrest.|The plug is checked before use and the socket has residual current protection.|2 5 10|Move the mixer to a dry bench. Route the cable through a fixed clip and have an electrician test it.|1 5 5|Facilities electrician to inspect and release the mixer for use.|Isolate immediately. Test before the mixer is used again.",
    ],
  },
  {
    places: [
      "Parcel sorting hall",
      "Retail distribution depot",
      "Packaging workshop",
      "Warehouse dispatch bay",
      "Goods receiving dock",
      "Order fulfilment centre",
    ],
    task: "Receiving pallets, packing cartons, checking stock and dispatching orders",
    rows: [
      "Loaded lift trucks reverse across a pedestrian route beside the pallet transfer gate.|Order pickers crossing the aisle and visiting drivers walking to the dispatch office.|A reversing truck can trap a person against a rack, causing crush injuries or death.|Drivers are authorised, speed is restricted and the crossing is marked on the floor.|3 5 15|Separate walking routes with steel barriers. Fit a self closing gate and remove stacked pallets from sight lines.|1 5 5|Transport supervisor to test visibility from the driving position and check the gate.|Stop crossings immediately and verify the new route before traffic resumes.",
      "Cartons stored above shoulder level can fall when an adjacent pallet is withdrawn.|Pickers below the rack and stock controllers counting goods in the aisle.|Falling goods may strike the head or shoulders, causing concussion or fractures.|Operators check damaged pallets before lifting and wrap each load before storage.|3 4 12|Move loose cartons to low shelves and fit retaining mesh to the exposed back of the rack.|1 4 4|Warehouse manager to inspect the mesh and sign off the revised storage plan.|Cordon off the affected bay now. Inspect before restocking and weekly thereafter.",
      "Cutting plastic straps under tension can release the free end towards the face.|Receiving staff opening pallets and drivers waiting alongside the cutting station.|A recoiling strap can cut the cheek or injure an eye. A blade can also cut fingers.|Staff use safety glasses and a recessed blade cutter at the designated workbench.|3 3 9|Use a strap cutter that holds both ends. Mark an exclusion zone and demonstrate the safe cutting position.|1 3 3|Receiving supervisor to check cutter condition and observe one cut per operator.|Before opening another strapped pallet. Repeat the check at each shift change.",
      "Heavy cartons are repeatedly carried from a low pallet to the packing bench.|Packers lifting bulky orders and pickers replenishing the packing line.|Repeated reaching and twisting can strain the back or lead to shoulder pain.|The team uses carts for long distances and two people handle oversized cartons.|4 3 12|Use a pallet positioner and roller table to keep cartons at waist height and eliminate carrying between stations.|2 3 6|Packing lead to check working height with staff and arrange servicing of the positioner.|Install before the next bulk order. Check the lift table at every shift start.",
      "Loose shrink wrap gathers beside the staging lane when pallets are unpacked.|Porters carrying stock and dispatch staff moving between the packing stations.|A foot caught in loose film can cause a fall onto the concrete floor and a fractured wrist.|A waste bin is provided and the team sweeps each aisle at the end of the shift.|3 3 9|Fit film collection bins at each unpacking point and require immediate removal of discarded wrapping.|1 3 3|Dispatch lead to inspect the staging lane and record any missed waste collections.|Clear the lane now. Inspect after each pallet is unpacked.",
    ],
  },
];
let seq = randomInt(1440);
export function scenario() {
  const n = seq++,
    set = sets[n % sets.length];
  const area =
    set.places[Math.floor(n / 2) % set.places.length] +
    " / unit " +
    randomUUID().slice(0, 5).toUpperCase();
  const minutes = (n * 47) % 1440;
  const time = [Math.floor(minutes / 60), minutes % 60]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
  const rows = [...set.rows];
  for (let i = rows.length - 1; i > 0; i--) {
    let j = randomInt(i + 1);
    [rows[i], rows[j]] = [rows[j], rows[i]];
  }
  return [
    ["", "Practice assessor", time, area, set.task],
    ...rows
      .slice(0, 4)
      .flatMap((row) =>
        row.split("|").map((s, i) => ([4, 6].includes(i) ? s.split(" ") : [s])),
      ),
    [""],
  ];
}
