// Ari's face is a small, original vector rig. Only the mouth and eyes
// change during a conversation. The label remains usable without motion.
export function portrait() {
  return `<svg class="ari" role="img" aria-label="Ari, a smiling robot interviewer wearing a headset" viewBox="0 0 320 256">
 <defs>
 <radialGradient id="pearl" cx=".37" cy=".16" r=".82"><stop stop-color="#fff"/><stop offset=".5" stop-color="#edf3ff"/><stop offset=".86" stop-color="#bbc2f5"/><stop offset="1" stop-color="#8286d5"/></radialGradient>
 <linearGradient id="ear" x2=".45" y2="1"><stop stop-color="#a5a0ff"/><stop offset=".48" stop-color="#8066f7"/><stop offset="1" stop-color="#4438a5"/></linearGradient>
 <linearGradient id="glass" x2=".42" y2="1"><stop stop-color="#344366"/><stop offset=".55" stop-color="#111936"/><stop offset="1" stop-color="#182241"/></linearGradient>
 <linearGradient id="led" x2="0" y2="1"><stop stop-color="#e0fffc"/><stop offset="1" stop-color="#5ddbf7"/></linearGradient>
 <g id="earpiece"><rect x="60" y="89" width="33" height="73" rx="15" fill="#393371"/><rect x="55" y="94" width="26" height="62" rx="13" fill="url(#ear)"/><path d="M61 111v22" stroke="#b6fbff" stroke-width="4" stroke-linecap="round"/></g>
 <g id="pupil"><rect x="-10" y="-16" width="20" height="33" rx="10" fill="url(#led)"/><circle cy="-9" cx="-3" r="4" fill="white"/></g>
 </defs>
 <ellipse cx="160" cy="247" rx="95" ry="10" fill="#0c082a" opacity=".25"/>
 <path d="M72 262Q74 206 125 196H195Q246 206 248 262" fill="url(#pearl)"/>
 <path d="M106 204Q160 257 214 204L194 192H126Z" fill="url(#ear)"/>
 <path d="M156 239q4-12 8 0 12 4 0 8-4 12-8 0-12-4 0-8" fill="#7052ed"/>
 <g class="headrig">
 <path d="M71 123C58 -17 261 -17 249 123" fill="none" stroke="#292454" stroke-width="13"/>
 <path d="M71 123C58 -17 261 -17 249 123" fill="none" stroke="#a197ff" stroke-width="6"/>
 <use href="#earpiece"/><use href="#earpiece" transform="translate(320 0) scale(-1 1)"/>
 <path d="M74 123Q72 35 160 35Q248 35 246 123Q250 207 160 208Q70 207 74 123Z" fill="url(#pearl)"/>
 <path d="M89 119Q90 72 160 72Q230 72 231 119Q234 180 160 180Q86 180 89 119Z" fill="url(#glass)" stroke="#848ac0" stroke-width="3"/>
 <path d="M100 106Q113 76 176 80Q130 83 100 106" fill="#fff" opacity=".26"/>
 <g class="look"><g class="blink"><use href="#pupil" x="128" y="121"/><use href="#pupil" x="192" y="121"/></g></g>
 <path d="M106 146h10m88 0h10" stroke="#f2a3d4" stroke-width="4" stroke-linecap="round" opacity=".77"/>
 <path class="smile" d="M147 146Q160 161 173 146" fill="none" stroke="#83f1ff" stroke-width="5" stroke-linecap="round"/>
 <ellipse class="talking" cx="160" cy="150" rx="12" ry="9" fill="#83f1ff"/>
 <path d="M250 138Q259 186 193 180" fill="none" stroke="#373360" stroke-width="5" stroke-linecap="round"/>
 <rect x="178" y="173" width="28" height="13" rx="6.5" fill="#433b86"/>
 <circle cx="186" cy="179" r="3" fill="#7ffff4"/>
 </g></svg>`;
}
