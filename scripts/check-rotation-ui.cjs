// Run with: electron scripts/check-rotation-ui.cjs
const { app, BrowserWindow, ipcMain } = require('electron')
require('../display-runtime.cjs').configureDisplay(app)
const fs = require('node:fs'), path = require('node:path'), os = require('node:os')
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'gestion-ui-'))
app.setPath('userData', profile)
const data = new Map(), errors = [], alerts = []
const documents = require('../print-documents.cjs').createPrintDocumentStore(path.join(profile, 'Documents impressions'))
ipcMain.handle('print-documents', (_, { action, payload }) => {
  if (!['list', 'add', 'read', 'rename', 'remove', 'restore'].includes(action)) throw Error('Unsupported document action')
  return documents[action](payload)
})
for (const name of ['read-data', 'write-data', 'show-alert-dialog', 'show-confirm-dialog', 'show-choice-dialog', 'get-paths', 'save-backup', 'open-tracking-pdf']) ipcMain.handle(name, (_, arg)=>{
  if (name === 'open-tracking-pdf'){if (Buffer.from(arg.bytes).subarray(0, 5).toString() !== '%PDF-') throw new Error('Invalid tracking PDF');data.set('trackingOpen', arg);return true}
  if (name === 'save-backup'){data.set('lastBackup', arg.content);return { success: true }}
  if (name === 'read-data') return data.get(arg) || []
  if (name === 'write-data'){data.set(arg.key, arg.data);return true}
  if (name === 'show-alert-dialog'){alerts.push(String(arg));return true}
  if (name === 'show-confirm-dialog') return true
  if (name === 'show-choice-dialog') return 0
  return {}
})
app.whenReady().then(async ()=>{
  if (process.platform === 'darwin' && app.isHardwareAccelerationEnabled()) {console.error('Hardware acceleration must be disabled on macOS');app.exit(1);return}

  const win = new BrowserWindow({ width: 1400, height: 1000, show: false, webPreferences: { preload: path.resolve('preload.js'), contextIsolation: true, backgroundThrottling: false } })
  win.webContents.on('console-message', (event)=>{if (event.level === 'error' && !event.message.includes('Failed to fetch'))errors.push(event.message)})
  try {
    await win.loadFile(path.resolve('frontend/index.html'))
    await new Promise(resolve=>setTimeout(resolve, 1500))
    const result = await win.webContents.executeJavaScript(`(async()=>{
      const assert=(ok,message)=>{if(!ok)throw new Error(message)}
      const app=await import(document.querySelector('script[type="module"][src^="app.js"]').src), api=await import('./api.js'), engine=await import('./rotations.js')
      const core=await import('./rotation-tools/core.js')
      const names=Array.from({length:14},(_,i)=>'Joueur '+(i+1)),players=names.map((nom,i)=>({nom,numero:i+1}))
      await api.saveJoueursTournoi(names);api.saveTirage(players);localStorage.setItem('tarot_mode','tables56')
      document.getElementById('nb-parties').value='4'
      app.setDernierDictRotations(engine.calculRotationsRainbow(players,4))
      await app.mettreAJourSelectRotationsEtTables();await app.updateRotationsDisplay()
      assert(document.querySelectorAll('#rotations-result .table-seat[role=button]').length>0,'interactive seats missing')
      await app.renderSaisieParTable()
      for(let attempt=0;attempt<20 && !document.querySelector('#container-saisie input.saisie-input');attempt++)await new Promise(r=>setTimeout(r,50))
      const scoreInput=document.querySelector('#container-saisie input.saisie-input'),totalCell=document.querySelector('#container-saisie td[data-total-idx]')
      assert(scoreInput && getComputedStyle(scoreInput).textAlign==='right','score input alignment failed: '+JSON.stringify({input:!!scoreInput,align:scoreInput && getComputedStyle(scoreInput).textAlign,html:document.getElementById('container-saisie').innerHTML.slice(0,200)}))
      assert(totalCell && getComputedStyle(totalCell).textAlign==='right' && Number(getComputedStyle(totalCell).fontWeight)>=700,'total alignment or weight failed')
      assert(parseFloat(getComputedStyle(totalCell).fontSize)>parseFloat(getComputedStyle(scoreInput).fontSize),'totals are not larger than score inputs')
        document.querySelector('[data-screen="feuille"]').click()
      for(let attempt=0;attempt<40 && !document.querySelector('#container-saisie input.saisie-input:not(:disabled)');attempt++)await new Promise(r=>setTimeout(r,50))
      const liveFields=[...document.querySelectorAll('#container-saisie tbody tr')].map(row=>row.querySelector('input.saisie-input:not(:disabled)')).filter(Boolean)
      assert(liveFields.length>0,'No editable score fields after opening score entry')
      for(let index=0;index<30;index++) {
        const input=liveFields[index % liveFields.length]
        input.focus();input.value=String(120+index*12);input.dispatchEvent(new Event('input',{bubbles:true}))
        input.dispatchEvent(new Event('change',{bubbles:true}));input.blur()
      }
      await new Promise(r=>setTimeout(r,400))
      assert(document.querySelectorAll('#container-saisie input.saisie-input').length>0,'score entry disappeared after repeated editing')
      await api.setScoresParTable([])
      ;(await import('./lib/score-drafts.js')).clearScoreDrafts()
      await app.renderSaisieParTable();await new Promise(r=>setTimeout(r,150))
      const before=core.signature(app.dernierDictRotations)
      const seats=[...document.querySelectorAll('#rotations-result .rotation-block')[1].querySelectorAll('.table-seat[role=button]')]
      seats[0].click();seats[4].click();await new Promise(r=>setTimeout(r,150))
      assert(core.signature(app.dernierDictRotations)!==before,'exchange did not change plan')
      const after=core.signature(app.dernierDictRotations)
      document.getElementById('rt-undo').click();await new Promise(r=>setTimeout(r,150))
      assert(core.signature(app.dernierDictRotations)===before,'undo failed')
      document.getElementById('rt-redo').click();await new Promise(r=>setTimeout(r,150))
      assert(core.signature(app.dernierDictRotations)===after,'redo failed')
      // Adding a round keeps edits and preserves the original reset target.
      app.setDernierDictRotations(engine.calculRotationsRainbow(players,5));await app.updateRotationsDisplay()
      assert(core.signature(Object.fromEntries(Object.entries(app.dernierDictRotations).slice(0,4)))===after,'adding a round moved edited placements')
      document.getElementById('rt-undo').click();await new Promise(r=>setTimeout(r,150))
      assert(core.signature(Object.fromEntries(Object.entries(app.dernierDictRotations).slice(0,4)))===before,'undo after adding a round failed')
      document.getElementById('rt-redo').click();await new Promise(r=>setTimeout(r,150))
      app.setDernierDictRotations(engine.calculRotationsRainbow(players,4));await app.updateRotationsDisplay()
      assert(core.signature(app.dernierDictRotations)===after,'removing a round moved edited placements')
      // A scored snapshot must block both direct changes and history traversal.
      localStorage.setItem('validated_manches_data',JSON.stringify({'Manche 2':[{table:1,players:['Joueur 1'],parties:[{scores:[12]}]}]}))
      document.getElementById('rt-undo').click();await new Promise(r=>setTimeout(r,150))
      assert(core.signature(app.dernierDictRotations)===after,'undo changed a scored round');assert(document.getElementById('custom-dialog-message').textContent.includes('protég'),'score protection message missing');document.querySelector('#custom-dialog-buttons button').click()
      const blocked=[...document.querySelectorAll('#rotations-result .rotation-block')[1].querySelectorAll('.table-seat[role=button]')]
      blocked[0].click();blocked[4].click();await new Promise(r=>setTimeout(r,150))
      assert(core.signature(app.dernierDictRotations)===after,'exchange changed a scored round');assert(document.getElementById('custom-dialog-message').textContent.includes('protég'),'exchange protection message missing');document.querySelector('#custom-dialog-buttons button').click()
      localStorage.removeItem('validated_manches_data')
      document.querySelector('[data-screen="rencontres"]').click();await new Promise(r=>setTimeout(r,150))
      assert(document.querySelectorAll('#rt-encounters article').length===2,'encounter summary groups missing')
      document.querySelector('[data-screen="parcours"]').click();await new Promise(r=>setTimeout(r,150))
      assert(document.querySelectorAll('#rt-itineraries article').length===14,'itineraries missing');assert(!document.getElementById('screen-parcours').classList.contains('hidden'),'parcours navigation failed')
      document.getElementById('rt-player').value=names[0];document.getElementById('rt-player').dispatchEvent(new Event('change'))
      assert(document.querySelectorAll('#rt-itineraries article').length===1,'player filter failed')
      const library=await import('./rotation-tools/library.js')
      assert((await library.readLibrary()).documents.length===6,'six fascicules missing')
      const txt=await library.extractDocument(new File(['Poignée test\\fDeuxième page'], 'test.txt',{type:'text/plain'}))
      assert(txt.pages.length===2,'TXT pages missing')
      const state=await library.readLibrary();state.documents.push({...txt,id:'test',title:'Document test'});await library.writeLibrary(state)
      document.querySelector('[data-screen="arbitrage"]').click();await new Promise(r=>setTimeout(r,150))
      assert(document.querySelectorAll('#arb-list .arb-library-row').length===7,'library list missing');assert(!document.getElementById('screen-arbitrage').classList.contains('hidden'),'arbitrage navigation failed')
      const query=document.getElementById('arb-query');query.value='poignee';query.dispatchEvent(new Event('input'))
      assert(document.querySelectorAll('#arb-results button').length>0,'accent insensitive search failed')
      // Exercise the actual replace/remove controls, retaining archived versions.
      document.querySelectorAll('#arb-list .arb-library-row')[6].querySelectorAll('button')[1].click();await new Promise(r=>setTimeout(r,150))
      assert((await library.readLibrary()).archives.length===1,'removed document was not archived')
      document.querySelector('#arb-archives button').click();await new Promise(r=>setTimeout(r,150))
      assert((await library.readLibrary()).documents.length===7,'archive restoration failed')
      document.querySelector('#arb-list .arb-library-row button').click()
      const transfer=new DataTransfer();transfer.items.add(new File(['Fascicule de remplacement'], 'replace.txt',{type:'text/plain'}))
      document.getElementById('arb-file').files=transfer.files
      document.getElementById('arb-title').value='Fascicule remplacé'
      document.getElementById('arb-form').dispatchEvent(new Event('submit',{cancelable:true}));await new Promise(r=>setTimeout(r,150))
      assert((await library.readLibrary()).archives.length===2,'replaced document was not archived')
      const pdfModule=await import('./rotation-tools/print-pdf.js')
      const bytes=await pdfModule.createTrackingSheetsPdf({rotations:app.dernierDictRotations,names,count:14,rounds:4,exclusions:[]},1)
      const imported=await library.extractDocument(new File([bytes],'fiche.pdf',{type:'application/pdf'}))
      assert(imported.pages.some(p=>p.includes('Joueur 1')),'PDF text extraction failed')
      await library.writeLibrary({documents:state.documents.slice(0,6),archives:[]})
      const allBytes=await pdfModule.createTrackingSheetsPdf({rotations:app.dernierDictRotations,names,count:14,rounds:4,exclusions:[]})
      const importedAll=await library.extractDocument(new File([allBytes],'fiches.pdf',{type:'application/pdf'}))
      assert(importedAll.pages.length===4,'all-player PDF pagination failed')
      assert(importedAll.pages[0].includes('Joueur 4'),'fourth sheet missing from first PDF page')
      window.print=()=>{throw new Error('Native printing must not be used')}
      document.getElementById('rt-pdf').click();await new Promise(r=>setTimeout(r,300))
      assert(!document.getElementById('rt-pdf-dialog'),'Printing dialog must be removed')
      assert(!document.getElementById('rt-print-all'),'Print buttons must be removed')
      return {before,after,pdf: Array.from(allBytes),pages:importedAll.pages.length}
    })()`)
    if (!data.get('trackingOpen')?.bytes) throw new Error('Tracking PDF not opened externally')
    fs.writeFileSync('/tmp/gestion-fiches-test.pdf', Buffer.from(result.pdf))
    await new Promise(resolve=>setTimeout(resolve, 300));const screenshot = await win.webContents.capturePage();fs.writeFileSync('/tmp/gestion-arbitrage-test.png', screenshot.toPNG())
    await win.webContents.reload()
    await new Promise(resolve=>setTimeout(resolve, 1800))
    const restored = await win.webContents.executeJavaScript(`(async()=>{const app=await import(document.querySelector('script[type="module"][src^="app.js"]').src);const core=await import('./rotation-tools/core.js');return core.signature(app.dernierDictRotations)})()`)
    if (restored !== result.after) throw new Error('History not restored after reload')
    // Save and restore through the application's real backup controls.
    await win.webContents.executeJavaScript(`document.getElementById('btn-sauvegarde').click();document.querySelector('#custom-dialog-buttons button').click()`)
    await new Promise(resolve=>setTimeout(resolve, 300))
    const backup = data.get('lastBackup')
    if (!backup || !JSON.parse(backup).rotationTools?.history?.current) throw new Error('Rotation history not included in backup')
    await win.webContents.executeJavaScript(`document.querySelector('#custom-dialog-buttons button')?.click()`)
    const restoreResult = await win.webContents.executeJavaScript(`(async()=>{
      const transfer=new DataTransfer();transfer.items.add(new File([${JSON.stringify(backup)}],'backup.json',{type:'application/json'}))
      const input=document.getElementById('input-backup-file');input.files=transfer.files;input.dispatchEvent(new Event('change'))
      await new Promise(r=>setTimeout(r,700))
      const app=await import(document.querySelector('script[type="module"][src^="app.js"]').src),core=await import('./rotation-tools/core.js')
      return core.signature(app.dernierDictRotations)
    })()`)
    if (restoreResult !== result.after) throw new Error('Backup restore changed the edited plan')
    // The full eight-player plan must show six repeats at round two,
    // even if only its first round is validated. Serpentin is excluded.
    await win.webContents.executeJavaScript(`(async()=>{
      const assert=(ok,text)=>{if(!ok)throw new Error(text)}
      const app=await import(document.querySelector('script[type="module"][src^="app.js"]').src),api=await import('./api.js'),engine=await import('./rotations.js')
      const players=Array.from({length:8},(_,i)=>({nom:'Test '+(i+1),numero:i+1}))
      api.saveTirage(players);localStorage.setItem('tarot_mode','normal')
      const plan=engine.calculRotationsRainbow(players,2)
      localStorage.setItem('validated_manches_data',JSON.stringify({'Manche 1':plan['Manche 1'].map(t=>({table:t.table,players:t.joueurs.map(p=>p.nom)}))}))
      document.getElementById('nb-parties').value='3';document.getElementById('cb-serpentin').checked=true
      app.setDernierDictRotations(plan);await app.updateRotationsDisplay()
      document.querySelector('[data-screen="rencontres"]').click();await new Promise(r=>setTimeout(r,150))
      assert(document.getElementById('rt-summary').textContent.includes('6 répétitions'),'full plan recap excluded unvalidated rounds')
      app.setDernierDictRotations({...plan,'Rotation 3':plan['Manche 1']});await app.updateRotationsDisplay()
      assert(document.getElementById('rt-summary').textContent.includes('6 répétitions'),'serpentin was counted in encounter recap')
      assert(document.getElementById('rt-summary').textContent==='6 répétitions','Encounter summary should contain only repetition count')
      localStorage.removeItem('validated_manches_data');document.getElementById('cb-serpentin').checked=false
    })()`)
    // A real unconstrained draw starts from a separate twelve-player tournament.
    await new Promise(resolve=>setTimeout(resolve, 1000))
    const twelve = Array.from({ length: 12 }, (_, i)=>'Nord test ' + (i + 1))
    await win.webContents.executeJavaScript(`(async()=>{
      const transfer=new DataTransfer();transfer.items.add(new File([${JSON.stringify(JSON.stringify({ joueursTournoi: twelve, joueurs: twelve, recap: [], classement: [] }))}],'new-tournament.json',{type:'application/json'}))
      const input=document.getElementById('input-backup-file');input.files=transfer.files;input.dispatchEvent(new Event('change'))
      await new Promise(r=>setTimeout(r,700))
      localStorage.setItem('tarot_mode','normal')
    })()`)
    // Tracking sheets must not mistake the last generated regular round for serpentin.
    await win.webContents.executeJavaScript(`(async()=>{
      const assert=(ok,text)=>{if(!ok)throw new Error(text)}
      const app=await import(document.querySelector('script[type="module"][src^="app.js"]').src),api=await import('./api.js'),engine=await import('./rotations.js')
      const players=Array.from({length:12},(_,i)=>({nom:'Nord test '+(i+1),numero:i+1}))
      api.saveTirage(players)
      document.getElementById('nb-parties').value='3';document.getElementById('cb-serpentin').checked=true
      app.setDernierDictRotations(engine.calculRotationsRainbow(players,2));await app.updateRotationsDisplay()
      document.querySelector('[data-screen="parcours"]').click();await new Promise(r=>setTimeout(r,150))
      const cards=[...document.querySelectorAll('#rt-itineraries article')]
      assert(cards.length===12,'tracking sheet roster should have 12 players')
      for(const card of cards){
        const rows=card.querySelectorAll('p')
        assert(rows.length===3,'tracking sheet should show 3 rounds')
        assert(!rows[1].textContent.includes('À définir') && rows[1].textContent.includes('Table'),'regular round 2 place was hidden')
        assert(rows[2].textContent.includes('À définir'),'serpentin should be pending')
      }
      document.getElementById('rt-pdf').click();await new Promise(r=>setTimeout(r,500))
      const pdfModule=await import('./rotation-tools/print-pdf.js')
      const {trackingPlan}=await import('./lib/tracking-plan.js')
      const bytes=await pdfModule.createTrackingSheetsPdf({rotations:trackingPlan(app.dernierDictRotations,{serpentinRound:3}),names:players.map(p=>p.nom),count:12,rounds:3,exclusions:[]})
      const library=await import('./rotation-tools/library.js')
      const pdf=await library.extractDocument(new File([bytes],'fiches.pdf'))
      assert(pdf.pages.length===3,'12 player sheets should occupy three A4 pages')
      const pending=pdf.pages.join(' ').match(/À définir/g)||[]
      assert(pending.length===12,'PDF should have exactly one pending round per player, got '+pending.length)
      document.getElementById('cb-serpentin').checked=false
    })()`)
    await win.webContents.executeJavaScript(`(async()=>{
      if(document.getElementById('rt-north-enabled') || document.getElementById('rt-north-dialog'))throw Error('Manual North controls still present')
      window.AudioContext=undefined
      document.getElementById('liste-joueurs-tournoi').replaceChildren()
      document.getElementById('btn-tirage').click();await new Promise(r=>setTimeout(r,900))
      const app=await import(document.querySelector('script[type="module"][src^="app.js"]').src)
      if(Object.values(app.dernierDictRotations)[0].flatMap(table=>table.joueurs).length!==12)throw Error('Ununconstrained draw lost players')
    })()`)
    if (alerts.length) throw new Error('Unexpected alerts: ' + alerts.join(' | '))
    if (errors.length) throw new Error(errors.join('\n'))
    console.log('PASS: startup, exchanges, undo/redo, encounters, itineraries, 6 fascicules, TXT/PDF import, accent search, archives, scored-round locks, round-count changes, reload persistence, backup restore, unconstrained draw')
    app.exit(0)
  } catch (error){console.error(error);console.error(errors);app.exit(1)}
})
