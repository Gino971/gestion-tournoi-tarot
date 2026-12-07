const { app, BrowserWindow, ipcMain } = require('electron')
require('../display-runtime.cjs').configureDisplay(app)
const fs = require('node:fs'), path = require('node:path'), os = require('node:os')
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'gestion-drafts-')))
const names = Array.from({ length: 8 }, (_, i)=>'Joueur ' + (i + 1))
const data = new Map([['liste-joueurs', names], ['joueurs-tournoi', names], ['scores_tournoi', names.map(n=>[n, 0])]])
for (const type of ['read-data', 'write-data', 'show-alert-dialog', 'show-confirm-dialog'])ipcMain.handle(type, async (_, payload)=>{
  if (type === 'read-data') return data.get(payload) || []
  if (type === 'write-data'){if (payload.key === 'scores_par_table') await new Promise(r=>setTimeout(r, 350));data.set(payload.key, payload.data);return true}
  return true
})
app.whenReady().then(async ()=>{
  const win = new BrowserWindow({ show: false, width: 1440, height: 1000, webPreferences: { preload: path.resolve('preload.js'), contextIsolation: true, backgroundThrottling: false } })
  try {
    await win.loadFile(path.resolve('frontend/index.html'));await new Promise(r=>setTimeout(r, 700))
    const expected = await win.webContents.executeJavaScript(`(async()=>{
      const ui=await import(document.querySelector('script[type=module][src^="app.js"]').src),api=await import('./api.js'),engine=await import('./rotations.js')
      const wait=ms=>new Promise(r=>setTimeout(r,ms)),assert=(ok,message)=>{if(!ok)throw Error(message)}
      const players=Array.from({length:8},(_,i)=>({nom:'Joueur '+(i+1),numero:i+1}))
      await api.saveTirage(players);localStorage.setItem('tarot_full_tirage',JSON.stringify(players))
      ui.setDernierDictRotations(engine.calculRotationsRainbow(players,4));await ui.mettreAJourSelectRotationsEtTables();await ui.updateRotationsDisplay()
      document.querySelector('[data-screen=feuille]').click();await wait(150)
      const select=document.getElementById('select-rotation')
      const field=()=>document.querySelector('#container-saisie .fast-table-card tbody input.saisie-input')
      field().value='90';field().dispatchEvent(new Event('input',{bubbles:true}))
      // Leave immediately, without a change/blur event or delayed native save.
      document.querySelector('[data-screen=plan]').click();await wait(100)
      document.querySelector('[data-screen=feuille]').click();await wait(150)
      assert(field().value==='90','Latest input was lost before autosave')
      field().value='120';field().dispatchEvent(new Event('input',{bubbles:true}))
      document.querySelector('[data-screen=plan]').click();await wait(100)
      document.querySelector('[data-screen=feuille]').click();await wait(150)
      assert(field().value==='120','Edited draft value lost')
      field().dispatchEvent(new Event('change',{bubbles:true}))
      const restoredRow=[...document.querySelectorAll('#container-saisie .fast-table-card:first-child tbody tr:first-child input')].map(i=>i.value)
      assert(JSON.stringify(restoredRow)===JSON.stringify(['120','-40','-40','-40']),'Restored defenders kept outdated values: '+JSON.stringify(restoredRow))
      let rows=document.querySelectorAll('#container-saisie .fast-table-card:first-child tbody tr')
      const second=rows[1].querySelector('input');second.value='-120';second.dispatchEvent(new Event('input',{bubbles:true}));second.dispatchEvent(new Event('change',{bubbles:true}))
      const other=document.querySelectorAll('#container-saisie .fast-table-card')[1].querySelector('tbody input')
      other.value='60';other.dispatchEvent(new Event('input',{bubbles:true}));other.dispatchEvent(new Event('change',{bubbles:true}))
      for(const screen of ['rencontres','parcours','soiree']){
        document.querySelector('[data-screen='+screen+']').click();await wait(100)
        document.querySelector('[data-screen=feuille]').click();await wait(150)
        assert(field().value==='120','First score lost after '+screen)
        assert(document.querySelectorAll('#container-saisie .fast-table-card:first-child tbody tr')[1].querySelector('input').value==='-120','Second score lost after '+screen)
      }
      assert((await api.getScoresTournoi()).every(row=>row.slice(1).every(v=>v===0)),'Draft must not validate global scores')
      select.selectedIndex=1;select.dispatchEvent(new Event('change'));await wait(150)
      assert([...document.querySelectorAll('#container-saisie input.saisie-input')].every(i=>i.value===''||i.disabled),'Scores leaked into another round')
      select.selectedIndex=0;select.dispatchEvent(new Event('change'));await wait(150)
      assert(field().value==='120','Round draft lost after visiting another round')
      return [...document.querySelectorAll('#container-saisie input.saisie-input')].map(i=>i.value)
    })()`)
    await win.reload();await new Promise(r=>setTimeout(r, 900))
    const actual = await win.webContents.executeJavaScript(`(async()=>{document.querySelector('[data-screen=feuille]').click();await new Promise(r=>setTimeout(r,150));return [...document.querySelectorAll('#container-saisie input.saisie-input')].map(i=>i.value)})()`)
    if (JSON.stringify(actual) !== JSON.stringify(expected)) throw Error('Reload lost or changed unvalidated scores')
    await win.webContents.executeJavaScript(`(async()=>{
      const wait=ms=>new Promise(r=>setTimeout(r,ms)),assert=(ok,message)=>{if(!ok)throw Error(message)}
      document.querySelector('#container-saisie .fast-table-card .btn-trash').click();await wait(500)
      document.querySelector('[data-screen=plan]').click();await wait(100);document.querySelector('[data-screen=feuille]').click();await wait(150)
      const cards=document.querySelectorAll('#container-saisie .fast-table-card')
      assert([...cards[0].querySelectorAll('input.saisie-input')].every(i=>i.value===''||i.disabled),'Explicit table reset resurrected its draft')
      assert(cards[1].querySelector('tbody input').value==='60','Resetting one table erased another table')
    })()`)
    console.log('PASS: immediate unvalidated edits survive every tab, round changes and reload with slow native saves; no score transfer before validation; explicit reset clears only its table.')
    app.exit(0)
  } catch (error){console.error(error);app.exit(1)}
})
