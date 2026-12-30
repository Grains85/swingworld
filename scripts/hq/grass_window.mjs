// Fixed four-frame window following a logged grass rebuild. A frame belongs
// to one group even when windows overlap. Proximity does not imply causation.
export function grassWindow({run, text}) {
    const group = () => ({ frames: 0, late: 0, longestMs: 0 });
    const nearby = group(), other = group();
    let events = 0, remaining = 0;
    for (let i = 0; i < run.length; i++) {
        const tick = run[i];
        if (i > 0) {
            const count = text.slice(run[i-1].index, tick.index).split("[HQ_GRASS_COUNT]").length - 1;
            if (count) {
                events += count;
                remaining = 4;
            }
        }
        const target = remaining ? nearby : other;
        if (remaining) remaining--;
        const wall = +tick[1];
        target.frames++;
        if (wall > 1000/60) target.late++;
        target.longestMs = Math.max(target.longestMs, wall);
    }
    return { events, nearby, other };
}
