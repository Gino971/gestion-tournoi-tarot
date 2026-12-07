// Run only with an isolated Electron profile; never reads the real tournament.
const { app, BrowserWindow, ipcMain } = require('electron')
require('../display-runtime.cjs').configureDisplay(app)
const fs = require('node:fs'), path = require('node:path'), os = require('node:os')
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'gestion-fixed-exclusion-')))
const names = ['Alain', 'Bernard', 'Claude', 'Denis', 'Emma', 'Fanny', 'Gilles', 'Henri', 'Isabelle']
const serpentin = process.argv.includes('--serpentin')
const data = new Map([['liste-joueurs', names], ['joueurs-tournoi', names]])
for (const type of ['read-data', 'write-data', 'show-alert-dialog', 'show-confirm-dialog', 'save-backup', 'open-tracking-pdf'])ipcMain.handle(type, (_, payload)=>{
  if (type === 'read-data') return data.get(payload) || []
  if (type === 'write-data'){data.set(payload.key, payload.data);return true}
  if (type === 'save-backup'){data.set('backup', JSON.parse(payload.content));return { success: true }}
  if (type === 'open-tracking-pdf'){data.set('pdf', payload.bytes);return true}
  return true
})
ipcMain.handle('print-documents', (_, payload)=>{if (payload.action === 'list') return [];if (payload.action === 'restore') return true;throw Error('Unexpected document action')})
app.whenReady().then(async ()=>{
  const win = new BrowserWindow({ show: false, width: 1440, height: 1000, webPreferences: { preload: path.resolve('preload.js'), contextIsolation: true, backgroundThrottling: false } })
  try {
    await win.loadFile(path.resolve('frontend/index.html'));await new Promise(r=>setTimeout(r, 1000))
    const result = await win.webContents.executeJavaScript(`(async()=>{
      const ui=await import(document.querySelector('script[type=module][src^="app.js"]').src),api=await import('./api.js')
      const assert=(ok,text)=>{if(!ok)throw Error(text)},wait=ms=>new Promise(r=>setTimeout(r,ms))
      async function until(fn){for(let i=0;i<100;i++){if(fn())return;await wait(100)}throw Error('Timed out waiting for UI')}
      window.AudioContext=undefined;window.webkitAudioContext=undefined
      document.getElementById('cb-serpentin').checked=${serpentin};document.getElementById('nb-parties').value='${serpentin ? 4 : 3}'
      document.getElementById('btn-tirage').click()
      await until(()=>document.querySelector('.choice-vertical-item'))
      const excluded=[...document.querySelectorAll('.choice-vertical-item')].find(b=>/exclu/i.test(b.textContent));assert(excluded,'Excluded mode choice missing');excluded.click()
      await until(()=>[...document.querySelectorAll('.choice-vertical-item')].some(b=>b.textContent.trim()==='Alain'))
      ;[...document.querySelectorAll('.choice-vertical-item')].find(b=>b.textContent.trim()==='Alain').click()
      await until(()=>JSON.parse(localStorage.getItem('fixed_exclusion_trial')||'null')?.basePlan && document.querySelectorAll('#container-saisie .fast-table-card').length===2)
      await wait(300)
      const state=JSON.parse(localStorage.getItem('fixed_exclusion_trial')),base=JSON.stringify(state.basePlan)
      const signature=plan=>JSON.stringify(Object.values(plan).map(ts=>ts.map(t=>t.joueurs.map(p=>p.nom))))
      const initialSignature=signature(ui.dernierDictRotations)
      const normalPositions=Object.values(state.basePlan).flatMap(ts=>ts.flatMap(t=>t.joueurs.map(p=>p.nom)))
      assert(!normalPositions.includes('Alain'),'First excluded must not have a nominal route')
      assert(Object.keys(state.basePlan).length===3,'Full nominal plan missing')
      document.querySelector('[data-screen=parcours]').click();await wait(250)
      const cards=[...document.querySelectorAll('#rt-itineraries article')]
      assert(cards.length===9,'Missing player sheets')
      for(const card of cards.filter(c=>c.querySelector('h3').textContent!=='Alain'))assert([...card.querySelectorAll('p')].slice(0,3).every(p=>p.textContent.includes('Table')),'Other players must have all regular positions from the start')
      const printedCards=cards.map(c=>c.textContent)
      document.getElementById('rt-pdf').click();await wait(250)
      const printedSheets=JSON.stringify(JSON.parse(localStorage.getItem('fixed_exclusion_trial')).printedSheets)
      document.querySelector('[data-screen=plan]').click();await wait(200)
      assert(document.querySelectorAll('#rotations-result .rotation-block:not(.hidden)').length===3,'Full regular plan should be visible')
      document.querySelector('[data-screen=feuille]').click();await wait(200)
      const select=document.getElementById('select-rotation');select.selectedIndex=2;select.dispatchEvent(new Event('change'));await wait(200)
      assert(!document.querySelector('#container-saisie .fast-table-card'),'Unknown future exclusion must block score entry')
      select.selectedIndex=0;select.dispatchEvent(new Event('change'));await wait(200)
      const expected=[]
      async function validate(worst,index){
        const totals={}
        for(const table of Object.values(ui.dernierDictRotations)[index]){
          const card=[...document.querySelectorAll('#container-saisie .fast-table-card')].find(c=>Number(c.dataset.table)===Number(table.table))
          assert(card,'Missing table during validation')
          const inputs=[...card.querySelectorAll('tbody tr:first-child input.saisie-input')]
          const seat=table.joueurs.findIndex(p=>p.nom===worst),attacker=seat>=0?seat:0,score=seat>=0?-90:30
          inputs[attacker].value=String(score);inputs[attacker].dispatchEvent(new Event('input',{bubbles:true}));inputs[attacker].dispatchEvent(new Event('change',{bubbles:true}))
          table.joueurs.forEach((p,i)=>{totals[p.nom]=i===attacker?score:-score/3})
        }
        const exclusions=await api.getExclusTournoi();totals[exclusions[index]]=180;expected.push(totals)
        const draftValues=[...document.querySelectorAll('#container-saisie input.saisie-input')].map(input=>input.value)
        document.querySelector('[data-screen=parcours]').click();await wait(100)
        document.querySelector('[data-screen=feuille]').click();await wait(150)
        assert(JSON.stringify([...document.querySelectorAll('#container-saisie input.saisie-input')].map(input=>input.value))===JSON.stringify(draftValues),'Unvalidated excluded-mode scores lost on navigation')
        await ui.performGlobalValidateManche();await wait(400)
        const scores=await api.getScoresTournoi()
        for(let r=0;r<expected.length;r++)for(const [name,value] of Object.entries(expected[r]))assert(scores.find(s=>s[0]===name)?.[r+1]===value,'Wrong score for '+name+' round '+r+': '+JSON.stringify(scores))
        return scores
      }
      await validate('Bernard',0)
      assert((await api.getExclusTournoi())[1]==='Bernard','Wrong next excluded player')
      assert(document.getElementById('excluded-replacement-note').textContent.includes('Alain remplace Bernard'),'Replacement announcement missing')
      const second=Object.values(ui.dernierDictRotations)[1].flatMap(t=>t.joueurs.map(p=>p.nom))
      assert(second.includes('Alain')&&!second.includes('Bernard'),'Alain must replace Bernard in round 2')
      await validate('Claude',1)
      const third=Object.values(ui.dernierDictRotations)[2].flatMap(t=>t.joueurs.map(p=>p.nom))
      assert(third.includes('Alain')&&third.includes('Bernard')&&!third.includes('Claude'),'First replacement must stay Alain while Bernard returns')
      assert(JSON.stringify(JSON.parse(localStorage.getItem('fixed_exclusion_trial')).basePlan)===base,'Nominal plan mutated after exclusions')
      const baseline=JSON.parse(base),actual=ui.dernierDictRotations
      const locate=(plan,name,r)=>Object.values(plan)[r].flatMap(t=>t.joueurs.map((p,i)=>({name:p.nom,place:i+'-'+t.table}))).find(p=>p.name===name)?.place
      assert(locate(actual,'Bernard',2)===locate(baseline,'Bernard',2),'Bernard did not return to his original route')
      document.querySelector('[data-screen=parcours]').click();await wait(200)
      const unchanged=[...document.querySelectorAll('#rt-itineraries article')].map(c=>c.textContent)
      assert(JSON.stringify(unchanged)===JSON.stringify(printedCards),'Player sheets changed after exclusions')
      document.getElementById('rt-pdf').click();await wait(200)
      assert(JSON.stringify(JSON.parse(localStorage.getItem('fixed_exclusion_trial')).printedSheets)===printedSheets,'Reopening PDF changed the initial sheets')
      document.querySelector('[data-screen=feuille]').click();await wait(200)
      await validate('Denis',2)
      if(${serpentin}){
        const last=Object.values(ui.dernierDictRotations).at(-1).flatMap(t=>t.joueurs.map(p=>p.nom))
        assert(last.length===9 && new Set(last).size===9 && last.includes('Alain'),'Serpentin must seat all players')
        assert(!(await api.getExclusTournoi())[3],'Serpentin must have no excluded player')
      }
      const scores=await api.getScoresTournoi()
      document.getElementById('btn-sauvegarde').click();document.querySelector('#custom-dialog-buttons button').click();await wait(300)
      return {base,actual:signature(ui.dernierDictRotations),scores,initialSignature}
    })()`)
    if (!data.get('pdf') || Buffer.from(data.get('pdf')).subarray(0, 5).toString() !== '%PDF-') throw Error('Tracking PDF not opened')
    const backup = data.get('backup')
    if (!backup?.rotationTools?.tournament?.exclusionState?.basePlan || !backup.rotationTools.tournament.exclusionState.printedSheets) throw Error('Fixed routes or initial printed sheets missing from general backup')
    await win.webContents.executeJavaScript(`(async()=>{
      localStorage.removeItem('fixed_exclusion_trial')
      const transfer=new DataTransfer();transfer.items.add(new File([${JSON.stringify(JSON.stringify(backup))}],'backup.json',{type:'application/json'}))
      const input=document.getElementById('input-backup-file');input.files=transfer.files;input.dispatchEvent(new Event('change'))
      await new Promise(r=>setTimeout(r,150));document.querySelector('#custom-dialog-buttons button').click();await new Promise(r=>setTimeout(r,500))
      if(!JSON.parse(localStorage.getItem('fixed_exclusion_trial')||'null')?.basePlan)throw Error('Restoration lost fixed routes')
    })()`)
    await win.webContents.reload();await new Promise(r=>setTimeout(r, 1200))
    const after = await win.webContents.executeJavaScript(`(async()=>{const ui=await import(document.querySelector('script[type=module][src^="app.js"]').src),api=await import('./api.js');return {actual:JSON.stringify(Object.values(ui.dernierDictRotations).map(ts=>ts.map(t=>t.joueurs.map(p=>p.nom)))),scores:await api.getScoresTournoi()}})()`)
    if (after.actual !== result.actual || JSON.stringify(after.scores) !== JSON.stringify(result.scores)) throw Error('Reload changed routes or scores')
    await win.webContents.executeJavaScript(`(async()=>{
      const api=await import('./api.js'),ui=await import(document.querySelector('script[type=module][src^="app.js"]').src)
      const wait=ms=>new Promise(r=>setTimeout(r,ms)),assert=(ok,message)=>{if(!ok)throw Error(message)}
      async function until(fn){for(let i=0;i<60;i++){if(fn())return;await wait(100)}throw Error('Composition timed out')}
      document.querySelector('[data-screen=joueurs]').click();await wait(150)
      document.getElementById('btn-manual-composition-joueurs').click()
      await until(()=>document.querySelector('.choice-vertical-item'))
      ;[...document.querySelectorAll('.choice-vertical-item')].find(b=>/exclu/i.test(b.textContent)).click()
      await until(()=>[...document.querySelectorAll('.choice-vertical-item')].some(b=>b.textContent.trim()==='Alain'))
      ;[...document.querySelectorAll('.choice-vertical-item')].find(b=>b.textContent.trim()==='Alain').click()
      await until(()=>!document.getElementById('composition-overlay').classList.contains('hidden'))
      const available=[...document.querySelectorAll('#comp-available-list .comp-item')].reverse()
      const expected=available.map(el=>decodeURIComponent(el.dataset.nom))
      for(const player of available)if(player.isConnected)player.click()
      await wait(300)
      document.getElementById('comp-validate').click();await wait(700)
      const state=JSON.parse(localStorage.getItem('fixed_exclusion_trial'))
      assert(state?.basePlan,'Composition did not retain fixed routes')
      const seated=Object.values(state.basePlan)[0].flatMap(t=>t.joueurs.map(p=>p.nom))
      assert(JSON.stringify(seated)===JSON.stringify(expected),'Manual composition order changed')
      const names=await api.loadJoueursTournoi()
      assert(names.includes('Alain')&&!names.includes('alain'),'Excluded identity spelling changed in composition')
      assert(names.length===9 && new Set(names).size===9,'Manual composition duplicated the excluded player')
      assert(!Object.values(ui.dernierDictRotations)[0].flatMap(t=>t.joueurs.map(p=>p.nom)).includes('Alain'),'First excluded was seated in composed round 1')
      document.querySelector('[data-screen=feuille]').click();await wait(250)
      const select=document.getElementById('select-rotation');select.selectedIndex=0;select.dispatchEvent(new Event('change'));await wait(250)
      for(const card of document.querySelectorAll('#container-saisie .fast-table-card')){
        const table=Object.values(ui.dernierDictRotations)[0].find(t=>Number(t.table)===Number(card.dataset.table))
        const seat=table.joueurs.findIndex(p=>p.nom==='Bernard'),inputs=card.querySelectorAll('tbody tr:first-child input')
        const input=inputs[seat>=0?seat:0];input.value=String(seat>=0?-90:30);input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}))
      }
      await ui.performGlobalValidateManche();await wait(500)
      assert((await api.getExclusTournoi())[1]==='Bernard','Manual round selected wrong exclusion')
      const actual=Object.values(ui.dernierDictRotations)[1].flatMap(t=>t.joueurs.map(p=>p.nom))
      assert(actual.includes('Alain')&&!actual.includes('Bernard'),'Manual round 2 plan failed replacement: '+JSON.stringify(actual))
      const headers=[...document.querySelectorAll('#container-saisie thead th')].map(th=>th.textContent)
      assert(headers.includes('Alain')&&!headers.some(n=>n.includes('Bernard')),'Manual round 2 score headers failed replacement: '+JSON.stringify(headers))
      for(const card of document.querySelectorAll('#container-saisie .fast-table-card')){
        const table=Object.values(ui.dernierDictRotations)[1].find(t=>Number(t.table)===Number(card.dataset.table))
        const seat=table.joueurs.findIndex(p=>p.nom==='Alain'),inputs=card.querySelectorAll('tbody tr:first-child input')
        const input=inputs[seat>=0?seat:0];input.value='90';input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}))
      }
      await ui.performGlobalValidateManche();await wait(400)
      const scores=await api.getScoresTournoi()
      assert(scores.find(row=>row[0]==='Alain')?.[2]===90,'Manual replacement score not assigned to Alain')
      assert(scores.find(row=>row[0]==='Bernard')?.[2]===180,'Manual excluded score not assigned to Bernard')


    })()`)
    console.log('PASS: full printed routes, constant first replacement, return to nominal seats, real three-round score identities, future-entry protection, backup and reload persistence.')
    app.exit(0)
  } catch (error){console.error(error);app.exit(1)}
})
