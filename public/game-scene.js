"use strict";

function renderIslandGame(canvas, islands, state) {
  const {ctx, width, height} = surface(canvas);
  if (width < 1 || height < 1) return;
  const zoom = Math.min(height * .117, width / (width < 530 ? 12.1 : 19.6));
  const anchor = width * (width < 530 ? .255 : .24);
  const horizon = height * .72;
  const px = x => anchor + (x - state.camera) * zoom;
  const py = y => horizon - y * zoom;
  const sky = ctx.createLinearGradient(0,0,0,height);
  sky.addColorStop(0,"#0e2838");
  sky.addColorStop(.52,"#1e5360");
  sky.addColorStop(1,"#6eaa96");
  ctx.fillStyle = sky;
  ctx.fillRect(0,0,width,height);

  const moonX = width*.81, moonY = height*.26, moonSize = Math.min(width,height)*.112;
  const halo = ctx.createRadialGradient(moonX,moonY,moonSize*.64,moonX,moonY,moonSize*2.6);
  halo.addColorStop(0,"#e8f1b85e"); halo.addColorStop(1,"#e8f1b800");
  ellipse(ctx, moonX,moonY,moonSize*2.6,moonSize*2.6,halo);
  ellipse(ctx, moonX,moonY,moonSize,moonSize,"#e8e7b5");
  for (const [ox,oy,ratio] of [[-.31,-.05,.22],[.27,.28,.15],[.1,-.42,.11]]) {
    ellipse(ctx, moonX+ox*moonSize, moonY+oy*moonSize, moonSize*ratio, moonSize*ratio,"#b6c89931");
  }
  for (let i=0;i<58;i++) {
    const sx = ((i * 163.19 - state.camera * 2.8) % width + width) % width;
    const sy = ((i * 71.3) % (height*.65));
    ctx.fillStyle = i % 8 === 0 ? "#fbeabd9a" : "#c5ead452";
    ctx.fillRect(sx,sy,i % 8 === 0 ? 2 : 1,i % 8 === 0 ? 2 : 1);
  }
  for (let i=0;i<3;i++) {
    const drift = state.camera * zoom * (.075+i*.052);
    const elevation = height*(.64+i*.105);
    const spacing = width*.48;
    ctx.beginPath();
    ctx.moveTo(0,height);
    ctx.lineTo(0,elevation);
    for (let j=-1;j<5;j++) {
      const x = j*spacing-drift%spacing;
      ctx.bezierCurveTo(x+spacing*.31,elevation-height*(.15-i*.028),x+spacing*.67,elevation+height*.025,x+spacing,elevation-height*.055);
    }
    ctx.lineTo(width,height);
    ctx.closePath();
    ctx.fillStyle = ["#457d7a65","#74a58b52","#a4c4a76d"][i];
    ctx.fill();
  }
  for (const [i,[from,to,top]] of islands.entries()) {
    const left = px(from), right = px(to), y = py(top);
    if (right < -30 || left > width+30) continue;
    drawFloatingIsland(ctx,left,right,y,zoom,i);
  }

  const nextGap = islands.find(([from,to],i) => i < islands.length-1 && state.x >= from-.1 && state.x <= to);
  if (nextGap && nextGap[1]-state.x < 4.7) {
    const to = px(nextGap[1]), y = py(nextGap[2]);
    ctx.fillStyle="#dfecac";
    for (let i=0;i<3;i++) ctx.fillRect(to-(i+1)*zoom*.23,y+5,2,3);
    polygon(ctx,[[to-10,y-4],[to-4,y-9],[to-4,y-3]],"#ffce81");
  }
  const beacon = px(state.finishX + .55);
  if (beacon > -60 && beacon < width+85) drawBeacon(ctx, beacon, py(islands[islands.length-1][2]), zoom);
  const floor = islands.find(([a,b])=>state.x>=a&&state.x<=b);
  if (floor && state.y >= floor[2]) {
    ellipse(ctx,px(state.x)+zoom*.07,py(floor[2])+.7,zoom*.47,zoom*.113,"#071f2f52");
  }
  drawIslandCat(ctx,px(state.x),py(state.y),zoom,state.stride,state.grounded);
}

function polygon(ctx, points, fill) {
  ctx.beginPath();
  for (const [i, [x,y]] of points.entries()) {
    if (!i) ctx.moveTo(x,y); else ctx.lineTo(x,y);
  }
  ctx.closePath(); ctx.fillStyle=fill; ctx.fill();
}

function ellipse(ctx,x,y,rx,ry,fill,angle=0) {
  ctx.beginPath(); ctx.ellipse(x,y,rx,ry,angle,0,Math.PI*2);
  ctx.fillStyle=fill; ctx.fill();
}

function drawFloatingIsland(ctx, left, right, y, zoom, id) {
  const depth = zoom*.38, width = right-left, bottom=y+zoom*(.88+(id%3)*.16);
  polygon(ctx,[[left,y],[right,y],[right-depth*.62,y+zoom*.56],[left+width*.74,bottom],
    [left+width*.22,bottom+zoom*.22],[left+depth*.23,y+zoom*.5]],"#24474d");
  polygon(ctx,[[left,y],[left+width*.28,y],[left+width*.22,bottom+zoom*.22],
    [left+depth*.23,y+zoom*.5]],"#315b5c");
  polygon(ctx,[[left+width*.62,y],[right,y],[right-depth*.62,y+zoom*.56],[left+width*.74,bottom]],"#376063");
  polygon(ctx,[[left,y],[left+depth,y-depth*.54],[right+depth,y-depth*.54],[right,y]],"#a9c69a");
  polygon(ctx,[[left,y],[right,y],[right-depth*.26,y+6],[left+depth*.15,y+7]],"#649675");
  ctx.fillStyle = "#d8e6ad"; ctx.fillRect(left+depth,y-2,width-depth,2);
  for (let i=1;i<=5;i++) {
    const tuft = left+width*(i/(6))+(i%2)*zoom*.2;
    ctx.fillStyle = i%2===1 ? "#d2df9f" : "#84bb92";
    ctx.fillRect(tuft,y-7,1.5,6);
    ctx.fillRect(tuft+2,y-5,1.4,3);
  }
}

function drawBeacon(ctx,x,y,zoom) {
  ctx.save(); ctx.translate(x,y); ctx.scale(zoom,zoom);
  const glow = ctx.createRadialGradient(0,-2.26,.04,0,-2.26,1.45);
  glow.addColorStop(0,"#ffdc657f"); glow.addColorStop(1,"#ffdf8000");
  ellipse(ctx,0,-2.26,1.45,1.45,glow);
  polygon(ctx,[[-.45,0],[.45,0],[.24,-1.97],[-.24,-1.97]],"#e4dcac");
  polygon(ctx,[[.12,-1.9],[.24,-1.97],[.45,0],[.12,0]],"#a8bf9b");
  ctx.fillStyle="#486d66"; ctx.fillRect(-.45,-.52,.9,.19);
  ctx.fillStyle="#244951"; ctx.fillRect(-.09,-.42,.18,.42);
  ctx.fillStyle="#ffdb7e"; ctx.fillRect(-.21,-2.37,.42,.42);
  polygon(ctx,[[-.38,-2.37],[0,-2.7],[.38,-2.37]],"#cb7452");
  ctx.restore();
}

function drawIslandCat(ctx,x,y,zoom,stride,grounded) {
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(zoom,zoom);
  const bob = grounded ? Math.sin(stride*2)*.027 : -.04;
  ctx.translate(0,bob);
  ctx.lineCap="round";
  ctx.beginPath();
  ctx.moveTo(-.37,-.45);
  ctx.bezierCurveTo(-.66,-.37,-.97,-.55,-.94,-.82-Math.sin(stride)*.10);
  ctx.lineWidth=.13; ctx.strokeStyle="#e7a567"; ctx.stroke();
  for (const [index,leg] of [-.38,-.18,.11,.29].entries()) {
    const swing = grounded ? Math.sin(stride+index*2)*.09 : Math.sin(index*2.7)*.13;
    ellipse(ctx,leg+swing,-.17,.093,.18,index%2===0?"#d89359":"#f2b378",swing*2);
    ellipse(ctx,leg+swing+.02,-.039,.11,.042,"#f5cc91");
  }
  ellipse(ctx,-.09,-.42,.46,.25,"#f0b374",-.07);
  polygon(ctx,[[.15,-.79],[.20,-1.12],[.44,-.91]],"#f1b47a");
  polygon(ctx,[[.45,-.91],[.68,-1.07],[.69,-.72]],"#e4a369");
  polygon(ctx,[[.22,-.84],[.24,-1.02],[.38,-.89]],"#eca792");
  ellipse(ctx,.43,-.68,.286,.244,"#f2b77d",.15);
  ellipse(ctx,.58,-.596,.139,.111,"#f7d6a0");
  ellipse(ctx,.48,-.739,.035,.045,"#254349");
  ellipse(ctx,.698,-.631,.034,.025,"#614246");
  ctx.fillStyle="#f7dfae"; ctx.fillRect(-.23,-.63,.035,.14); ctx.fillRect(-.36,-.60,.03,.116);
  polygon(ctx,[[.113,-.62],[.39,-.464],[.28,-.39],[.075,-.52]],"#8fcdb6");
  polygon(ctx,[[.15,-.49],[-.13,-.40+Math.sin(stride)*.04],[.004,-.54]],"#63a994");
  ctx.restore();
}
