// The crane, as a list of folds. `bring: [[from, to]]` means "fold the paper at
// `from` onto `to`"; the crease, the layers that move and their order follow
// from that. The sheet is 100 wide with its center at (0, 0).
const CRANE = (() => {
  const PUFF = typeof CRANE_PUFF !== 'undefined' ? CRANE_PUFF : null; // the last step's shape, from crane-puff.js
  const side = 25*Math.SQRT2, corner = 50*(Math.SQRT2-1), tip = -50*Math.SQRT2;
  const kite = [[[-side,-side],[0,50+tip]], [[side,-side],[0,50+tip]]];
  const narrow = s => [[[s*corner,-corner], [0, tip+Math.hypot(corner, corner+tip)]]];
  const LEG_UP = [[0,tip],[0,27]];
  return [
    { move:'fold', bring:[[[0,50],[0,-50]]], label:'Fold in half', text:'Start with the white side up. Fold the top edge down to the bottom edge.' },
    { move:'unfold', label:'Unfold', text:'Unfold.' },
    { move:'fold', bring:[[[50,0],[-50,0]]], label:'Fold the other way', text:'Fold the right edge over to the left edge.' },
    { move:'unfold', label:'Unfold', text:'Unfold.' },
    { move:'fold', bring:[[[-50,50],[50,-50]]], label:'Fold corner to corner', text:'Fold the top left corner down to the bottom right corner.' },
    { move:'unfold', label:'Unfold', text:'Unfold.' },
    { move:'fold', bring:[[[50,50],[-50,-50]]], label:'Make a triangle', text:'Fold the top right corner down to the bottom left corner, and leave it folded.' },
    { move:'squareBase', label:'Corners inside', text:'Push the two side corners inside, down to the bottom corner. All four corners meet, and you have a small square.' },
    { move:'fold', bring:kite, label:'Crease the sides', text:'Fold both side corners in to the center line, through the top two layers.' },
    { move:'unfold', label:'Unfold', text:'Unfold.' },
    { move:'liftPoint', point:'TR', sides:['T','R'], under:['TL','BR'], label:'Lift the front', text:'Lift the front corner all the way up. The sides fold in along your creases. Press flat.' },
    { move:'turnOver', label:'Turn over', text:'Turn the whole model over.' },
    { move:'fold', bring:kite, label:'Crease the sides', text:'Same again on this side: fold both side corners in to the center line.' },
    { move:'unfold', label:'Unfold', text:'Unfold.' },
    { move:'liftPoint', point:'BL', sides:['B','L'], under:['BR','TL'], label:'Lift the front', text:'Lift the front corner all the way up and press flat. The top points are the wings; the two bottom points will be the neck and tail.' },
    { move:'fold', bring:narrow(-1), label:'Narrow the neck', text:'Fold the left side in to the center line. This makes the neck thinner.' },
    { move:'turnOver', label:'Turn over', text:'Turn the model over.' },
    { move:'fold', bring:narrow(1), label:'Narrow its other side', text:'Fold the right side in to the center line. That is the other side of the neck.' },
    { move:'fold', bring:[[[6,-30],[-6,-30]]], label:'Turn page', text:'Turn the right side over to the left, like the page of a book. The whole neck is now in front.' },
    { move:'fold', bring:[LEG_UP], label:'Neck up', text:'Fold the neck straight up.' },
    { move:'fold', bring:[[[-11,-14],[11,-14]]], label:'Turn page back', text:'Turn the page back. The neck is now tucked between the wings.' },
    { move:'fold', bring:narrow(-1), label:'Narrow the tail', text:'Now the tail. Fold the left side in to the center line.' },
    { move:'turnOver', label:'Turn over', text:'Turn the model over.' },
    { move:'fold', bring:narrow(1), label:'Narrow its other side', text:'Fold the right side in to the center line.' },
    { move:'fold', bring:[[[6,-30],[-6,-30]]], label:'Turn page', text:'Turn the right side over to the left. The whole tail is now in front.' },
    { move:'fold', bring:[LEG_UP], label:'Tail up', text:'Fold the tail straight up.' },
    { move:'fold', bring:[[[-11,-14],[11,-14]]], label:'Turn page back', text:'Turn the page back, so the tail is tucked between the wings too.' },
    { move:'pull', points:[{ corner:'BR', fold:LEG_UP, to:-38 }, { corner:'TL', fold:LEG_UP, to:42 }], label:'Pull out neck and tail', text:'Pull the neck out to one side and the tail out to the other.' },
    { move:'tuck', corner:'BR', fold:LEG_UP, size:15, from:-38, to:-118, label:'Make the head', text:'Push the tip of the neck down inside itself to make the head.' },
    { move:'fold', bring:[[[0,29.2],[0,-35.6]], [[0,29.2],[0,-35.6]]], behind:[false,true], angle:82, turn:-50, label:'Open the wings', text:'Fold the wings down and out to the sides.' },
    { move:'bend', shape:PUFF, closest:0.95, label:'Puff out the body', text:'Hold both wings close to the body and gently pull them apart. The body opens up and gets round.' },
  ];
})();
if(typeof module !== 'undefined') module.exports = CRANE;
