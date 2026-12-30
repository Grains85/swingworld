// Injected into the local test page only, never bundled with the game.
const pause = ms => new Promise(r => setTimeout(r, ms));
const signal = async (s) => await fetch('/__ref_event?s=' + encodeURIComponent(s), { method: 'POST', headers: { 'x-run': '__NONCE__' } });
try {
    await signal('mounted');
    for (let i = 0; i < 240 && !window.__swingworld?.getMode()?.field; i++)
        await pause(250);
    const api = window.__swingworld, m = api.getMode();
    api.setPlayerProfile('adult');
    const rs = await import('/src/modes/fantasy/course/roundSetup.ts');
    rs.setRoundSetup({ tee: 'yellow', mulligans: true });
    const summer = new URLSearchParams(location.search).get("hqSummerStudy") === "1";
    if (summer) {
        const looks = await import('/src/modes/fantasy/course/golfLaunchOptions.ts');
        looks.setSeason("summer");
    }
    m.loadHole(0);
    await pause(1500);
    await signal('key ' + m.hqKey());
    if (m.hqKey() !== 'autumn-ridge/1/' + (summer ? 'summer' : 'autumn') + '/day/yellow')
        throw Error("wrong course");
    for (let i = 0; i < 240 && !document.body.classList.contains('hq-overlay-active'); i++)
        await pause(250);
    if (!document.body.classList.contains('hq-overlay-active'))
        throw Error('overlay timeout');
    await pause(4500);
    await signal('capture-start');
    await pause(800);
    await signal('start-tee');
    await pause(6000);
    await signal('stop');
    m.startFlyover();
    if (!m.flyover)
        throw Error('flyover did not start');
    await signal('start-flight');
    for (let i = 0; i < 700 && m.flyover; i++)
        await pause(100);
    if (m.flyover)
        throw Error('flyover timeout');
    await signal('stop');
    await pause(1800);
    const dyn = await import('/src/modes/fantasy/course/ballDynamics.ts');
    const log = (event, o) => signal(event + ' ' + JSON.stringify(o));
    // A persisted reward bag can supply different balls on consecutive swings.
    // Isolate only this benchmark instance, without consuming stored rewards.
    if (typeof m.takeSpecialBall !== 'function')
        throw Error('missing ball selector');
    m.takeSpecialBall = () => null;
    await signal('standard-ball');
    for (let attempt = 0; attempt < 2; attempt++) {
        if (attempt) {
            m.takeMulligan();
            await pause(1700);
        }
        const event = { speed: 0.91, direction: 0, loft: 0.5, source: "test", ballSpeedMs: 64, launchAngle: 0.23 };
        const prepared = m.launchOf(event, false);
        await log('setup', { start: m.ballPos, aim: m.aimHeading, wind: m.wind, dyn: dyn.getBallDynamics(), launch: prepared.launch, vel: prepared.vel, spin: prepared.spin, profile: prepared.assist });
        if (m.getActiveLie().strokes !== 0)
            throw Error('mulligan did not restore tee');
        api.emitShot(event);
        const trace = [];
        let next = 0;
        for (let i = 0; i < 800 && m.inFlight; i++) {
            if (m.flightTime >= next) {
                trace.push([m.flightTime, m.ballPos.x, m.ballPos.y, m.ballPos.z, m.ballVel.y]);
                next += 1;
            }
            if (i === 2)
                await signal(attempt ? 'start-repeat' : 'start-shot');
            await pause(50);
        }
        await signal('stop');
        if (m.inFlight || trace.length < 2)
            throw Error('shot incomplete');
        await log('land', { ball: m.ballPos, ballType: m.shotBall, trace });
        await pause(1300);
        if (!attempt)
            await signal('capture-end');
        await pause(800);
    }
    const [px, pz] = m.field.pinPos;
    for (let turn = 0; turn < 5 && !m.putting; turn++) {
        if (m.getActiveLie().holed)
            throw Error('finished without putting');
        const x = m.ballPos.x, z = m.ballPos.z, d = Math.hypot(px - x, pz - z);
        const remain = d > 178 ? Math.max(98, d - 145) : 6.5;
        const tx = px + (x - px) * remain / d, tz = pz + (z - pz) * remain / d;
        await log('approachTarget', { x, z, d, tx, tz, remain });
        m.shootAt(tx, tz);
        for (let i = 0; i < 200 && !m.inFlight; i++)
            await pause(25);
        if (!m.inFlight)
            throw Error('approach not started');
        await signal('start-approach' + turn);
        for (let i = 0; i < 750 && m.inFlight; i++)
            await pause(50);
        await signal('stop');
        if (m.inFlight)
            throw Error('approach incomplete');
        await pause(1800);
        await log('rest', { ball: m.ballPos, surface: m.field.sampleSurface(m.ballPos.x, m.ballPos.z) });
        await signal('capture-rest' + turn);
    }
    if (!m.putting)
        throw Error('green not reached');
    await signal('capture-green');
    await signal('start-green');
    await pause(5200);
    await signal('stop');
    m.shootAt(px, pz);
    for (let i = 0; i < 200 && !m.inFlight; i++)
        await pause(25);
    if (!m.inFlight || !m.shotPutt)
        throw Error('putt did not start');
    await signal('start-putt');
    for (let i = 0; i < 440 && m.inFlight; i++)
        await pause(50);
    await signal('stop');
    if (m.inFlight)
        throw Error('putt incomplete');
    await pause(900);
    await log('puttResult', { ball: m.ballPos, holed: m.getActiveLie().holed });
    await signal('capture-putt');
    await signal('done');
}
catch (e) {
    await signal('failed ' + String(e));
}
