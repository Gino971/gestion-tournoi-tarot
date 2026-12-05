// Run with: electron scripts/check-layout-ui.cjs. Uses an isolated profile only.
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs'), path = require('node:path'), os = require('node:os')
require('../display-runtime.cjs').configureDisplay(app)
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'gestion-layout-')))
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1280, height: 900, webPreferences: { backgroundThrottling: false } })
  if (process.argv.includes('--iphone')) win.webContents.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1')
  win.webContents.on('console-message', event => { if (event.level === 'error') console.error(event.message) })
  try {
    await win.loadFile(path.resolve('frontend/index.html'))
    await new Promise(resolve => setTimeout(resolve, 600))
    await win.webContents.executeJavaScript(`(async()=>{
      const api=await import('./api.js')
      const names=Array.from({length:48},(_,i)=>'Joueur de test '+(i+1))
      await api.saveListeJoueurs(names);await api.saveJoueursTournoi(names.slice(0,24));await api.setScoresTournoi(names.slice(0,24).map((name,i)=>[name,240-i*20,240-i*20]))
      await api.saveTirage(names.slice(0,24).map((nom,i)=>({nom,numero:i+1})))
    })()`)
    await win.reload()
    await new Promise(resolve => setTimeout(resolve, 600))
    await win.webContents.executeJavaScript(`(async()=>{
      const api=await import('./api.js'),engine=await import('./rotations.js')
      const app=await import(document.querySelector('script[type=module][src^="app.js"]').src)
      app.setDernierDictRotations(engine.calculRotationsRainbow(await api.loadTirage(),4))
      await app.mettreAJourSelectRotationsEtTables();await app.updateRotationsDisplay()
      const library=await import('./rotation-tools/library.js')
      await library.writeLibrary({documents:[{id:'layout',title:'Règlement de test avec un titre assez long',pages:[Array.from({length:80},(_,i)=>'Ligne '+i+' : une poignée est annoncée.').join('\\n')]}],archives:[]})
    })()`)
    const failures = []
    for (const width of (process.argv.includes('--plan-only') ? [390] : [1440, 1024, 794, 650, 390])) {
      win.setSize(width, 900)
      await new Promise(resolve => setTimeout(resolve, 100))
      for (const screen of ['joueurs', 'feuille', 'plan', 'soiree', 'classement', 'cognin', 'recap', 'timer', 'rencontres', 'parcours', 'arbitrage', 'impressions', 'aide']) {
        const result = await win.webContents.executeJavaScript(`(async()=>{
          const screen=${JSON.stringify(screen)},issues=[]
          document.querySelector('[data-screen="'+screen+'"]').click()
          scrollTo(0,0);await new Promise(r=>setTimeout(r,120))
          const root=document.getElementById('screen-'+screen)
          if(screen==='joueurs' && innerWidth>700){
            const left=document.getElementById('liste-joueurs').getBoundingClientRect(),right=document.getElementById('liste-joueurs-tournoi').getBoundingClientRect()
            if(Math.abs(left.top-right.top)>1)issues.push('Player lists are not aligned at the top')
            const draw=document.getElementById('btn-tirage').getBoundingClientRect(),compose=document.getElementById('btn-manual-composition-joueurs').getBoundingClientRect()
            if(innerWidth>=1024 && (Math.abs(draw.top-compose.top)>2 || draw.left>=compose.left))issues.push('Draw and composition buttons are not on the same row')
          }
          const visible=el=>el.getClientRects().length && getComputedStyle(el).visibility!=='hidden'
          const describe=el=>el.id||el.textContent.trim().slice(0,45)||el.tagName
          function inspect(){
            const elements=[...root.querySelectorAll('.screen-command-bar button,.screen-command-bar input,.screen-command-bar select,.screen-command-bar h2,.secondary-command-bar button,.secondary-command-bar input,.secondary-command-bar select,.secondary-command-bar h3')].filter(visible)
            for(let i=0;i<elements.length;i++){
              const a=elements[i],ar=a.getBoundingClientRect()
              if(!a.closest('.rt-parcours-toolbar,.player-draw-actions') && (ar.left < -1 || ar.right > innerWidth+1))issues.push('Outside viewport: '+describe(a))
              for(const b of elements.slice(i+1)){
                if(a.contains(b)||b.contains(a))continue
                const br=b.getBoundingClientRect()
                if(Math.min(ar.right,br.right)-Math.max(ar.left,br.left)>1 && Math.min(ar.bottom,br.bottom)-Math.max(ar.top,br.top)>1)issues.push('Overlap: '+describe(a)+' / '+describe(b))
              }
            }
            const primary=root.querySelector('.screen-command-bar')
            if(primary){
              const pr=primary.getBoundingClientRect()
              for(const el of primary.querySelectorAll('button,input,select,h2')){
                if(!visible(el))continue
                const r=el.getBoundingClientRect()
                if(r.top<pr.top-1 || r.bottom>pr.bottom+1)issues.push('Outside command band: '+describe(el))
              }
            }
          }
          inspect()
          if(screen==='feuille' && /iPhone/.test(navigator.userAgent)){
            const bar=root.querySelector('.screen-command-bar'),key=bar.querySelector('[data-score-sign]')
            if(getComputedStyle(bar).position!=='fixed')issues.push('iPhone command bar must be fixed, not sticky')
            if(!key || !key.getClientRects().length)issues.push('iPhone sign key missing from fixed commands')
          }
          if(screen==='feuille'){
            const label=document.getElementById('select-rotation-exclu'),button=document.getElementById('btn-validate-manche-header')
            label.classList.add('hidden');const before=button.getBoundingClientRect()
            label.innerHTML='Exclu : <strong>Joueur de test au nom long</strong>';label.classList.remove('hidden')
            const after=button.getBoundingClientRect(),lr=label.getBoundingClientRect(),select=document.getElementById('select-rotation').getBoundingClientRect()
            if(Math.abs(before.left-after.left)>1 || Math.abs(before.top-after.top)>1)issues.push('Validation button moved when excluded player appeared')
            if(Math.abs(lr.left-root.querySelector('.screen-command-bar').getBoundingClientRect().left)>1 || lr.right>select.left || Math.abs(lr.top-select.top)>25)issues.push('Excluded player must stay on the left of the command row')
            inspect();label.classList.add('hidden')
          }
          if(screen==='arbitrage'){
            const query=document.getElementById('arb-query');query.value='poignee';query.dispatchEvent(new Event('input'))
            root.querySelector('.arb-result').click();await new Promise(r=>setTimeout(r,120));inspect()
            const mark=root.querySelector('#arb-text mark'),reader=root.querySelector('#arb-reader .secondary-command-bar')
            if(mark.getBoundingClientRect().top<reader.getBoundingClientRect().bottom || mark.getBoundingClientRect().bottom>innerHeight)issues.push('Search result hidden behind fixed commands')
          }
          // Add inert content only to ensure even empty result screens can be scrolled.
          const filler=document.createElement('div');filler.style.height='1500px';root.append(filler)
          scrollTo(0,500);await new Promise(r=>setTimeout(r,80));inspect();filler.remove();scrollTo(0,0)
          return [...new Set(issues)]
        })()`)
        failures.push(...result.map(message => `${width}px / ${screen}: ${message}`))
      }
      console.log(`Checked all 13 screens at ${width}px`)
    }
    for (const width of [1440, 1024, 650]) {
      win.setSize(width, 900)
      await win.webContents.executeJavaScript(`(async()=>{
        const app=await import(document.querySelector('script[type=module][src^="app.js"]').src),engine=await import('./rotations.js'),api=await import('./api.js')
        document.querySelector('[data-screen="plan"]').click()
        const toggle=document.getElementById('plan-view-toggle');toggle.checked=true
        for(const count of [8,12,16]){
          document.getElementById('nb-parties').value=String(count)
          const players=Array.from({length:28},(_,i)=>({nom:'Joueur long '+(i+1),numero:i+1}));api.saveTirage(players)
          app.setDernierDictRotations(engine.calculRotationsRainbow(players,count))
          await app.mettreAJourSelectRotationsEtTables();await app.updateRotationsDisplay()
          await new Promise(r=>setTimeout(r,100))
          const tables=[...document.querySelectorAll('.plan-table-view')]
          if(!tables.length || tables[0].querySelectorAll('thead th').length!==count+1)throw Error('Missing round columns in wide-table test')
          if(tables.length!==2)throw Error('Expected exactly two player tables')
          const left=tables[0].getBoundingClientRect(),right=tables[1].getBoundingClientRect()
          if(Math.abs(left.top-right.top)>1 || right.left-left.right<30)throw Error('Player tables must stay side by side with a clear gap')
          for(let i=0;i<tables.length;i++)for(const other of tables.slice(i+1)){
            const a=tables[i].getBoundingClientRect(),b=other.getBoundingClientRect()
            if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>1 && Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)throw Error('Player tables overlap with '+count+' rounds at '+innerWidth+'px')
          }
        }
      })()`)
    }
    console.log('PASS: player tables never overlap with 8, 12 or 16 rounds at three widths.')
    await win.webContents.executeJavaScript(`(async()=>{
      document.querySelector('[data-screen="plan"]').click()
      const toggle=document.getElementById('plan-view-toggle');toggle.checked=true;toggle.dispatchEvent(new Event('change'))
      await new Promise(r=>setTimeout(r,150))
      scrollTo(0,0)
      const wrap=document.querySelector('.plan-table-view-wrap')
      wrap.style.flex='none';wrap.style.height='160px';wrap.style.width='280px'
      const body=wrap.querySelector('tbody')
      // Make the first zone tall enough to scroll within that table, rather than into the next zone.
      while(body.rows.length<12)body.append(body.rows[0].cloneNode(true))
      wrap.scrollTop=70;wrap.scrollLeft=80
      await new Promise(r=>setTimeout(r,80))
      if(!wrap.scrollTop || !wrap.scrollLeft)throw Error('Plan test did not scroll both axes')
      const heading=wrap.querySelector('thead th.col-player'),rect=heading.getBoundingClientRect()
      const atCenter=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2)
      if(!heading.contains(atCenter))throw Error('Player column heading covered after scrolling')
      const rowHeader=wrap.querySelector('tbody th.col-player'),otherHeading=wrap.querySelector('thead th:nth-child(2)')
      if(Number(getComputedStyle(heading).zIndex)<=Number(getComputedStyle(rowHeader).zIndex) || Number(getComputedStyle(heading).zIndex)<=Number(getComputedStyle(otherHeading).zIndex))throw Error('Corner heading must stay above both sticky axes')
      wrap.style.removeProperty('flex');wrap.style.removeProperty('height');wrap.style.removeProperty('width')
    })()`)
    console.log('PASS: player column heading remains visible after vertical and horizontal scrolling.')
    win.setSize(794, 900)
    await win.webContents.executeJavaScript("document.querySelector('[data-screen=soiree]').click();scrollTo(0,0)")
    await new Promise(resolve => setTimeout(resolve, 150))
    fs.writeFileSync('/tmp/gestion-layout-soiree.png', (await win.webContents.capturePage()).toPNG())
    if (failures.length) throw new Error(failures.join('\n'))
    console.log('PASS: screen command bands fit without overlapping before and after scrolling.')
    app.exit(0)
  } catch (error) { console.error(error);app.exit(1) }
})
