const starPath='M0-8 2-2 8 0 2 2 0 8-2 2-8 0-2-2Z';
const cube=`<path d="M0-58 56-27V37L0 68-56 37V-27Z" fill="url(#cube-left)" stroke="#c8a5ff" stroke-width="2" stroke-linejoin="round"/><path d="m0-58 56 31L0 5-56-32Z" fill="url(#cube-top)"/><path d="M0 5 56-27V37L0 68Z" fill="url(#cube-right)"/><path d="M0 5v63M-56-27 0 5 56-27" fill="none" stroke="#e0c9ff" stroke-width="2"/><path d="m-33-26 33-18 30 17L0-9Z" fill="none" stroke="#ead5ff" opacity=".55"/><path d="m16 20 24-13m-24 26 15-8" stroke="#d2b0fb" opacity=".6" stroke-width="3" stroke-linecap="round"/>`;
const coin=`<ellipse rx="25" ry="26" fill="url(#gold)" stroke="#f8dfa0" stroke-width="2"/><ellipse rx="18" ry="20" fill="none" stroke="#986838" stroke-width="1.5"/><path d="m4-15-14 18H1l-5 12L12-5H1Z" fill="#795033"/><path d="M-12-16-17-9" stroke="#fff2c4" stroke-width="3" stroke-linecap="round"/>`;
export function buildWorld(){
 let seed=19;const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
 const stars=Array.from({length:75},(_,i)=>{const x=rand()*1550+25,y=rand()*710+20,r=rand()*1.35+.45;return `<circle id="star-${i}" class="star" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" opacity="${(.15+rand()*.45).toFixed(2)}"/>`;}).join('');
 return `<title id="world-title">MagiとShidenの星魔法</title><defs>
 <radialGradient id="nebula"><stop stop-color="#69449d" stop-opacity=".2"/><stop offset=".45" stop-color="#69449d" stop-opacity=".1"/><stop offset=".8" stop-color="#69449d" stop-opacity=".02"/><stop offset="1" stop-color="#69449d" stop-opacity="0"/></radialGradient>
 <radialGradient id="candidate-halo"><stop stop-color="#b577f3" stop-opacity=".3"/><stop offset=".3" stop-color="#b577f3" stop-opacity=".18"/><stop offset=".6" stop-color="#b577f3" stop-opacity=".06"/><stop offset=".85" stop-color="#b577f3" stop-opacity=".01"/><stop offset="1" stop-color="#b577f3" stop-opacity="0"/></radialGradient>
 <radialGradient id="pool"><stop stop-color="#bd8afa" stop-opacity=".25"/><stop offset="1" stop-color="#bd8afa" stop-opacity="0"/></radialGradient>
 <linearGradient id="cube-left" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#9e66db"/><stop offset="1" stop-color="#482b78"/></linearGradient>
 <linearGradient id="cube-top"><stop stop-color="#d2affb"/><stop offset="1" stop-color="#9d6ae0"/></linearGradient>
 <linearGradient id="cube-right" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#7950b4"/><stop offset="1" stop-color="#3d285f"/></linearGradient>
 <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff0b1"/><stop offset=".45" stop-color="#d3a859"/><stop offset="1" stop-color="#b18548"/></linearGradient>
 <linearGradient id="bag" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#7953a4"/><stop offset="1" stop-color="#3a2859"/></linearGradient>
 <linearGradient id="beam"><stop stop-color="#e1b9ff" stop-opacity="0"/><stop offset="1" stop-color="#e1b9ff"/></linearGradient>
 <g id="block-shape">${cube}</g><g id="coin-shape">${coin}</g>
 </defs>
 <ellipse cx="1120" cy="370" rx="420" ry="290" fill="url(#nebula)"/>
 <g id="stars">${stars}</g>
 <g stroke="#aa88ce" fill="none" opacity=".1"><path d="M70 181 163 130 212 206 330 164M1240 78 1320 140 1420 114 1510 196M1260 690 1387 641 1452 717"/><circle cx="163" cy="130" r="4"/><circle cx="1320" cy="140" r="4"/><circle cx="1387" cy="641" r="4"/></g>
 <g id="cosmic-ring" transform="translate(1100 363)"><ellipse rx="325" ry="205" stroke="#6d4d88" stroke-width="1" fill="none" opacity=".3"/><ellipse rx="345" ry="220" stroke="#86619f" stroke-width=".7" fill="none" opacity=".15"/><path d="M-330 0h660M0-208v416" stroke="#76548b" opacity=".1"/><circle cx="0" cy="-205" r="3" fill="#ac7bd0"/><circle cx="325" r="3" fill="#ac7bd0"/></g>
 <text class="network-label" x="1120" y="142" text-anchor="middle">Shiden Network</text><text class="network-status" id="network-status" x="1120" y="178" text-anchor="middle"></text>
 <g id="chain-links"><path class="network-link" d="M1000 365 1075 345M1165 345 1240 365M1330 365 1390 345"/><path id="adoption-link" d="M876 366 910 365" stroke="#ddbeff" stroke-width="4" stroke-linecap="round" opacity="0"/></g>
 <g id="chain-blocks"><g transform="translate(955 357) scale(.82)"><use href="#block-shape"/></g><g transform="translate(1120 337) scale(.82)"><use href="#block-shape"/></g><g transform="translate(1285 357) scale(.82)"><use href="#block-shape"/></g><g transform="translate(1440 337) scale(.62)" opacity=".35"><use href="#block-shape"/></g></g>
 <g id="network-activity" aria-hidden="true">${[0,1,2].map(i=>`<g id="chain-pulse-${i}" opacity="0"><circle r="9" fill="url(#pool)"/><circle r="2.7" fill="#e4caff"/></g>`).join('')}<g id="network-orbit"><circle r="7" fill="url(#pool)"/><circle r="2" fill="#c5a1e4" opacity=".6"/></g></g>
 <g id="validators">${[0,1,2].map(i=>`<g transform="translate(${955+i*165} ${i===1?251:271})"><circle r="17" fill="#1d1434" stroke="#9c79bf" stroke-width="1.5"/><circle id="validation-light-${i}" r="10" fill="#d3a6ff" opacity=".15"/><path id="validation-check-${i}" d="m-6 0 4 4 8-8" fill="none" stroke="#f2e4ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0"/></g>`).join('')}</g>
 <g id="inspection-ring" opacity="0"><ellipse cx="830" cy="367" rx="77" ry="87" fill="none" stroke="#d3a4ff" stroke-width="2" stroke-dasharray="13 12"/><ellipse cx="830" cy="367" rx="92" ry="102" fill="none" stroke="#855ab0" opacity=".4"/></g>
 <ellipse id="magic-pool" cx="366" cy="754" rx="278" ry="73" fill="url(#pool)"/>
 <g id="magic-floor" transform="translate(366 752)"><ellipse rx="216" ry="39" fill="none" stroke="#c39be2" opacity=".4"/><ellipse rx="190" ry="31" fill="none" stroke="#ae80d4" opacity=".35"/><path d="M-173-22 180 17-74 36 28-38 115 31-173-22" fill="none" stroke="#bb93dc" opacity=".28"/><path d="M-225 0h450M0-43v86" stroke="#dfc188" opacity=".3"/></g>
 <ellipse id="shadow" cx="340" cy="743" rx="142" ry="21" fill="#06040d" opacity=".4"/>
 <foreignObject id="character" x="0" y="126" width="762" height="662" pointer-events="none">
  <canvas xmlns="http://www.w3.org/1999/xhtml" id="magi" aria-hidden="true" style="display:block;width:100%;height:100%"></canvas>
 </foreignObject>
 <g id="idle-motes" opacity="0" aria-hidden="true">${[0,1,2].map(i=>`<g id="idle-mote-${i}"><path d="${starPath}" fill="#e6cf98"/></g>`).join('')}</g>
 <g id="creation-particles">${Array.from({length:15},(_,i)=>`<g id="data-${i}" opacity="0"><rect x="-5" y="-5" width="10" height="10" rx="2" fill="${i%3===0?'#e9d396':'#bd94f2'}"/><path d="M-2 0h4" stroke="#fff0ff" stroke-width="1"/></g>`).join('')}</g>
 <g id="flight-trail" fill="none" stroke="url(#beam)" stroke-width="3" stroke-linecap="round" opacity="0"><path d="M640 260Q745 168 830 367"/></g>
 <g id="candidate-glow" opacity="0"><ellipse rx="166" ry="166" fill="url(#candidate-halo)"/></g>
 <g id="candidate" opacity="0"><use href="#block-shape"/></g>
 <g id="celebration" opacity="0">${Array.from({length:12},(_,i)=>`<g id="spark-${i}"><path d="${starPath}" class="spark"/></g>`).join('')}</g>
 <g id="reward-ray" opacity="0"><path d="M1120 457Q865 635 370 479" fill="none" stroke="#d3b27a" opacity=".25" stroke-width="2" stroke-dasharray="4 9"/></g>
 <g id="reward-coins">${[0,1,2].map(i=>`<g id="reward-coin-${i}" opacity="0"><use href="#coin-shape"/></g>`).join('')}</g>
 <g id="purse" transform="translate(610 719)"><ellipse cx="0" cy="65" rx="88" ry="14" fill="#080411" opacity=".4"/><path d="M-56-23C-72-6-91 19-80 43C-66 76 66 76 80 43C91 19 72-6 56-23Z" fill="url(#bag)" stroke="#b797d8" stroke-width="2.5"/><path d="M-54-6C-71 14-78 34-63 45C-40 62 40 62 63 45C78 34 71 14 54-6" fill="none" stroke="#bea5dd" stroke-dasharray="3 5" opacity=".5"/><path d="M-37-17Q-53 13-47 39M37-17Q53 13 47 39" fill="none" stroke="#ba94e0" opacity=".25" stroke-width="3"/><path d="M0-14 7 1 23 3 11 14 14 30 0 22-14 30-11 14-23 3-7 1Z" fill="url(#gold)"/><path id="purse-opening" d="M-58-20Q0-72 58-20Q0 5-58-20Z" fill="#160d27" opacity="0"/><g id="purse-back"><path d="M-59-20Q0-77 59-20" stroke="url(#gold)" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M-4-48 9-62" stroke="#e8c47b" stroke-width="5"/><circle cx="11" cy="-65" r="8" fill="url(#gold)"/></g><g id="purse-lid"><path d="M-59-20Q0-68 59-20" stroke="url(#gold)" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M4-45-9-59" stroke="#e8c47b" stroke-width="5"/><circle cx="-11" cy="-62" r="8" fill="url(#gold)"/></g><circle cx="-59" cy="-20" r="5" fill="url(#gold)"/><circle cx="59" cy="-20" r="5" fill="url(#gold)"/></g>
 <g id="deposit-coin" opacity="0"><use href="#coin-shape"/></g>
 <g id="speech" opacity="0"><path d="M45 51h620q22 0 22 22v55q0 22-22 22H336l-24 18 5-18H45q-22 0-22-22V73q0-22 22-22Z" fill="#2e1e45" stroke="#a783bf" stroke-opacity=".65" stroke-width="1.5"/><text id="speech-text" class="speech-text" x="355" y="116" text-anchor="middle"></text></g>
 <g id="adopted-burst" opacity="0" transform="translate(830 367)"><circle r="75" fill="none" stroke="#e1c2ff" stroke-width="2"/><path d="m-16 0 12 12 23-26" stroke="#f2e4ff" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>`;
}
