const { app } = require('electron');
const { setTimeout: pause } = require('node:timers/promises');
const live = process.argv.includes('--live');
const manualConsent = live && process.argv.includes('--manual-consent');
let success = false;
const consentWaitMs = manualConsent ? 180000 : 0;
const deadline = setTimeout(() => app.exit(2), consentWaitMs + 125000);
app.once('browser-window-created', (_, win) => {
  const page = win.webContents;
  page.once('did-finish-load', async () => {
    const run = code => page.executeJavaScript(code);
    const click = selector => run('document.querySelector(' + JSON.stringify(selector) + ').click()');
    const wait = async (selector, ms = 5000) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if (await run('!!document.querySelector(' + JSON.stringify(selector) + ')')) return;
        if (await run('!!document.querySelector(".error-copy")')) throw Error(String(await run('document.querySelector(".error-copy").innerText')).split(process.env.SMARTSPECTRA_API_KEY || '___').join('[redacted]').slice(0,220));
        await pause(200);
      }
      throw Error('Timed out waiting for ' + selector);
    };
    try {
      await wait('.start-button:disabled');
      if (live) {
        if (manualConsent) {
          win.focus();
          console.log('Waiting for participant to consent and open the case');
          await wait('.interrogation-layout', consentWaitMs);
          console.log('Open the case accepted');
          await wait('.interrogation-layout[data-camera-profile="pulse-only"]');
          await wait('.camera-state.active', 24000);
        } else {
          await click('input[type=checkbox]');
          await wait('.start-button:enabled');
          if (process.argv.includes('--pulse-only')) {
            await wait('option[value="pulse"]');
            await run("document.querySelector('select').value='pulse';document.querySelector('select').dispatchEvent(new Event('change',{bubbles:true}))");
            await wait('option[value="pulse"]:checked');
          }
          await click('.start-button');
          await wait('.camera-state.active', 15000);
        }
        console.log('Camera opened');
        await pause(2000);
        console.log('Preview', await run(`(() => {
          const canvas = document.querySelector('.camera-preview-frame canvas');
          if (!canvas) return 'browser stream';
          const p = canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
          let sum = 0, peak = 0;
          for (let i=0; i<p.length; i+=4) {
            const v = (p[i]+p[i+1]+p[i+2])/3;
            sum += v;
            peak = Math.max(v,peak);
          }
          return peak < 25 ? 'almost black' : sum / (canvas.width*canvas.height) < 40 ? 'dim' : 'lit';
        })()`));
        await wait('.signal-pill.online', 65000);
        if (await run('!!document.querySelector(".demo-trigger")')) throw Error('Unexpected demo control');
        console.log('Stable baseline received');
        await wait('.note-entry[data-topic="shift"].rewritten', 25000);
        await wait('[data-cue-source="live"][data-cue-kind="pulse"]');
        console.log('Verified pulse-triggered rewrite of The Tuesday shift');
      } else {
        await click('.consent-panel .end-button');
        await wait('.demo-trigger:enabled');
        await click('.demo-trigger');
        await wait('.note-entry.rewritten');
      }
      await wait('.objection button');
      await click('.objection button:last-child');
      await wait('.objection p');
      if (!(await run('document.querySelector(".objection p").textContent.startsWith("Objection sustained")'))) throw Error('Evidence challenge failed');
      await click('.seal');
      await click('.verdict-btn.highlight');
      await wait('.sealed-result');
      if (!(await run('document.querySelector(".debrief-header small").textContent.includes("0 STILL DISPUTED")'))) throw Error('Restored edit still counted');
      await wait('.camera-state:not(.active)');
      await click('.start-button');
      await wait('.consent-check input:not(:checked)');
      if (!live) {
        await click('.consent-panel .end-button');
        await wait('.demo-trigger:enabled');
        await click('.demo-trigger');
        await wait('.objection button');
        await click('.objection button:first-child');
        await wait('.objection p');
        await click('.verdict-btn:first-child');
        await wait('.objection-result');
        if (!(await run('document.querySelector(".debrief-header small").textContent.includes("1 STILL DISPUTED") && !document.querySelector(".sealed-result")'))) throw Error('Restart or rejected objection failed');
        console.log('PASS rejected objection and clean second case');
      }
      console.log('PASS', live ? 'live' : 'rehearsal', 'rewrite, seal, verdict, restart');
      success = true;
    } catch (err) {
      console.error(err.message);
      if (live) console.log('Camera guidance', await run('document.querySelector(".baseline-caption")?.textContent.includes("face") ? "check face visibility" : "see camera panel"'));
    } finally {
      await run('document.querySelector(".signal-panel .end-button")?.click()').catch(() => {});
      if (live && !success) {
        try {
          await wait('.camera-state:not(.active)', 6000);
          console.log('Camera off');
        } catch { console.error('Could not confirm camera release in UI'); }
      }
      await pause(1200);
      clearTimeout(deadline);
      app.exit(success ? 0 : 1);
    }
  });
});
