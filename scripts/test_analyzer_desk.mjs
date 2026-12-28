import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
const fixture=JSON.parse(readFileSync(new URL('fixtures/research-nfl-full.json',import.meta.url),'utf8'));
function load(){const window={};const context={window,Number,String,Array,Math,Intl,Date,Promise};vm.runInNewContext(readFileSync(new URL('../assets/js/research-chat.js',import.meta.url),'utf8'),context);vm.runInNewContext(readFileSync(new URL('../assets/js/analyzer-desk-evidence.js',import.meta.url),'utf8'),context);vm.runInNewContext(readFileSync(new URL('../assets/js/analyzer-desk.js',import.meta.url),'utf8'),context);return window.ppAnalyzerDesk;}
const clone=v=>JSON.parse(JSON.stringify(v));
const options={now:'2026-10-30T20:00:00Z'};

test('Full preview shows all valid source signals',()=>{const api=load();const m=api.buildModel(fixture,0,options);assert.equal(m.signals.length,6);assert.deepEqual(Array.from(m.signals,s=>s.name),['DVOA','Matchup','Injury','AdvancedStats','Volume','EnhancedTrends']);const html=api.render(m,0,'all','all','');assert.match(html,/DVOA/);assert.match(html,/>Injury</);assert.match(html,/AdvancedStats/);assert.match(html,/not written by AI/);});
test('summary-only records suppress injected signals and logs',()=>{const api=load();const data=clone(fixture);data.props[0].detail='summary';data.props[0].signals[0].name='SHOULD_NEVER_RENDER';const m=api.buildModel(data,0,options);assert.equal(m.signals.length,0);assert.equal(m.logs.length,0);assert.doesNotMatch(api.render(m,0,'all','all',''),/SHOULD_NEVER_RENDER/);});
test('historical records keep exact dates; missing and future observations never become zeros',()=>{const api=load();const data=clone(fixture);data.game_logs=[{game_date:'2025-12-28',season:2025,passing_yards:0,passing_attempts:1,home_away:'home',team:'GB',opponent:'BAL'},{game_date:'2026-11-01',season:2026,passing_yards:100},{game_date:'2026-10-27',season:2026,passing_yards:100},{game_date:'2026-10-19',season:2026,passing_yards:null},{game_date:'2026-02-30',season:2026,passing_yards:100},{game_date:'2026-10-18',season:2026,passing_yards:''}];const m=api.buildModel(data,0,options);assert.equal(m.logs.length,1);assert.equal(m.logs[0].value,0);assert.equal(m.logs[0].team,'GB');assert.equal(api.filteredHistory(m,'current','all').rows.length,0);assert.match(api.render(m,0,'all','all',''),/2025-12-28/);});
test('history filters keep source rows and totals in agreement',()=>{const api=load();const m=api.buildModel(fixture,0,options);const all=api.filteredHistory(m,'all','all');const home=api.filteredHistory(m,'all','home');const away=api.filteredHistory(m,'recent','away');assert.equal(all.rows.length,5);assert.equal(all.above,2);assert.equal(all.below,3);assert.equal(all.attempts,172);assert.equal(home.rows.length,3);assert.equal(home.attempts,110);assert.equal(away.rows.length,2);assert.equal(away.attempts,62);assert.equal(all.push,0);});
test('switching a selected prop binds the history and available signal scores to that record',()=>{const api=load();const first=api.buildModel(fixture,0,options);const second=api.buildModel(fixture,1,options);assert.equal(first.prop.line,264.5);assert.equal(second.prop.line,1.5);assert.equal(second.prop.stat,'pass_tds');assert.deepEqual(Array.from(second.signals,s=>s.name),['Volume','EnhancedTrends','AdvancedStats','Matchup','DVOA','Injury']);assert.equal(api.filteredHistory(second,'all','all').above,2);const summary=clone(fixture);summary.props[1].detail='summary';assert.equal(api.buildModel(summary,1,options).logs.length,0);});
test('escaping protects player, team, opponent and arbitrary signal labels',()=>{const api=load();const data=clone(fixture);data.player.player_name='<img src=x onerror=alert(1)>';data.player.team='<script>';data.props[0].signals[0].name='<svg onload=x>';data.game_logs[0].opponent='"><img onerror=x>';const m=api.buildModel(data,0,options);const html=api.render(m,0,'all','all','');assert.doesNotMatch(html,/<img|<script|<svg onload/);assert.match(html,/&lt;img/);assert.match(html,/&lt;svg/);});
test('a different public line is not claimed to be a moved equivalent offer',()=>{const api=load();const prop=fixture.props[0];assert.equal(api.lineNotice('Jacoby Brissett',prop,[{player_name:'Other Player',stat_type:'pass_yds',line:259.5}]),null);assert.equal(api.lineNotice('Jacoby Brissett',prop,[{player_name:'Jacoby Brissett',stat_type:'pass_yds',line:264.5}]),null);const note=api.lineNotice(' Jacoby  BRISSETT ',prop,[{player_name:'Jacoby Brissett',stat_type:'pass_yds',line:259.5}]);assert.match(note,/not verified as the same offer/);assert.doesNotMatch(note,/moved|now|was/);});
test('invalid source rows do not mount a plausible fabricated read',()=>{const api=load();assert.equal(api.buildModel({status:'unavailable'},0,options),null);const data=clone(fixture);data.props[0].line=null;assert.equal(api.buildModel(data,0,options).index,1);data.props[1].line=null;assert.equal(api.buildModel(data,0,options),null);data.props[0].line=0;data.props[0].confidence=1000;const m=api.buildModel(data,0,options);assert.equal(m.prop.line,0);assert.equal(m.prop.confidence,null);});
test('workload follows the selected market',()=>{const api=load();const data=clone(fixture);data.props[0].stat_type='rush_yds';const rush=api.buildModel(data,0,options);assert.equal(rush.workloadLabel,'rush attempts');assert.equal(api.filteredHistory(rush,'all','all').attempts,13);data.props[0].stat_type='rec_yds';const receiving=api.buildModel(data,0,options);assert.equal(receiving.workloadLabel,'targets');assert.equal(api.filteredHistory(receiving,'all','all').attempts,null);});
test('the analyzer wires Desk while retaining the homepage handoff and fallback renderer',()=>{const html=readFileSync(new URL('../analyzer/index.html',import.meta.url),'utf8');assert.match(html,/analyzer-desk\.js\?v=/);assert.match(html,/analyzer-desk\.css\?v=/);assert.match(html,/window\.ppAnalyzerDesk \|\| window\.ppResearchChat/);assert.match(html,/onPropChange:/);assert.match(html,/get\('q'\)/);assert.match(html,/get\('sport'\)/);});

test('recorded explanations require matching source, time and visible signal identity',()=>{const api=load(), data=clone(fixture),p=data.props[0];p.source_analysis_id=12;p.analyzed_at='2026-10-30T20:00:00Z';p.analysis={source:'recorded_agent_outputs',source_analysis_id:12,analyzed_at:p.analyzed_at,signals:[{name:'DVOA',score:p.signals[0].score,direction:p.signals[0].direction,reasons:['<script>bad</script>']},{name:'Injury',score:99,direction:'OVER',reasons:['SECRET']}],limitations:[]};let m=api.buildModel(data,0,options);let html=api.render(m,0,'all','all','');assert.match(html,/Recorded explanation/);assert.match(html,/&lt;script&gt;bad/);assert.doesNotMatch(html,/<script>|SECRET/);p.analysis.source_analysis_id=13;html=api.render(api.buildModel(data,0,options),0,'all','all','');assert.doesNotMatch(html,/Recorded explanation|&lt;script&gt;bad/);p.analysis.source_analysis_id=12;p.analysis.analyzed_at='2026-10-30T19:00:00Z';assert.equal(api.buildModel(data,0,options).enriched,false);p.analysis.analyzed_at=p.analyzed_at;p.detail='summary';assert.equal(api.buildModel(data,0,options).enriched,false);});
test('NBA history mapping does not manufacture missing logs',()=>{const api=load(),data=clone(fixture);data.props[0].stat_type='points';data.game_logs=[];const m=api.buildModel(data,0,{...options,sport:'nba'});assert.equal(m.sport,'NBA');assert.equal(m.workloadLabel,'minutes');assert.equal(m.logs.length,0);assert.match(api.render(m,0,'all','all',''),/No stored games returned/);});

function boundFixture(){const data=clone(fixture),p=data.props[0];p.source_analysis_id=12;p.analyzed_at='2026-10-30T20:00:00Z';p.analysis={source:'recorded_agent_outputs',source_analysis_id:12,analyzed_at:p.analyzed_at,signals:[]};return data;}
function fakeContainer(){const handlers={};return {innerHTML:'',addEventListener:(k,f)=>handlers[k]=f,removeEventListener:k=>delete handlers[k],contains:()=>true,querySelector:()=>null,click(){const target={closest(){return this},hasAttribute:k=>k==='data-desk-generate'};handlers.click({target});},change(n){handlers.change({target:{value:String(n),matches:selector=>selector==='[data-desk-select]'}});},dispatchClick(target){handlers.click({target});},historyChange(date){handlers.change({target:{value:date,matches:selector=>selector==='[data-desk-history-game]'}});}};}
const flush=()=>new Promise(r=>setTimeout(r,0));
const response=(source=12)=>({status:'ok',brief:{headline:'<script>Injected</script>',takeaway:'safe'},provenance:{source_analysis_id:source,analyzed_at:'2026-10-30T20:00:00Z',generated_at:'2026-10-30T21:00:00Z'}});
test('generation is explicit, duplicate clicks are suppressed, and output is escaped',async()=>{const api=load(),c=fakeContainer();let calls=0,resolve;api.mountResearchChat(c,{lookup:boundFixture(),...options,requestBrief:()=>{calls++;return new Promise(r=>resolve=r);}});assert.equal(calls,0);c.click();c.click();await flush();assert.equal(calls,1);resolve(response());await flush();assert.match(c.innerHTML,/&lt;script&gt;Injected/);assert.doesNotMatch(c.innerHTML,/<script>Injected/);});
test('generation ignores results after selection changes or destruction',async()=>{for(const action of ['change','destroy']){const api=load(),c=fakeContainer();let resolve;const desk=api.mountResearchChat(c,{lookup:boundFixture(),...options,requestBrief:()=>new Promise(r=>resolve=r)});c.click();await flush();if(action==='change')c.change(1);else desk.destroy();resolve(response());await flush();assert.doesNotMatch(c.innerHTML,/Injected/);}});
test('generation rejects mismatched provenance and handles allowance and availability',async()=>{for(const [result,expected] of [[response(99),/couldn't finish/],[{status:'allowance_exhausted'},/used your free AI breakdown/],[{status:'budget_exhausted'},/AI breakdown isn't available/],[{status:'unavailable'},/AI breakdown isn't available/],[{status:'account_allowance_unavailable'},/aren't included with your account/],[{status:'already_attempted'},/couldn't finish/]]){const api=load(),c=fakeContainer();api.mountResearchChat(c,{lookup:boundFixture(),...options,requestBrief:async()=>result});c.click();await flush();assert.match(c.innerHTML,expected);assert.doesNotMatch(c.innerHTML,/Injected|You can try again/);}});

const approved=JSON.parse(readFileSync(new URL('fixtures/research-desk-approved.json',import.meta.url),'utf8'));
test('approved example retains all signals, four dated games and three market offers',()=>{const api=load();const m=api.buildModel(approved,0,options);assert.equal(m.signals.length,5);assert.equal(m.logs.length,4);assert.equal(m.offers.length,3);const h=api.filteredHistory(m,'all','all');assert.equal(h.attempts,35);assert.equal(h.above,0);assert.equal(h.totalValue,0);assert.equal(api.filteredHistory(m,'current','all').rows.length,0);const html=api.render(m,0,'all','all','');assert.match(html,/2025-11-16/);assert.match(html,/2025-12-28/);assert.match(html,/data-desk-history-game/);assert.match(html,/Sleeper/i);assert.match(html,/PrizePicks/i);assert.match(html,/DraftKings/i);});
test('duplicate enriched signal names fail closed for recorded reasons',()=>{const api=load(),data=boundFixture();const signal=data.props[0].signals[0];data.props[0].analysis.signals=[{...signal,reasons:['SHOULD NOT RENDER']},{...signal,reasons:['SHOULD NOT RENDER']}];const html=api.render(api.buildModel(data,0,options),0,'all','all','');assert.doesNotMatch(html,/SHOULD NOT RENDER/);});
test('saved brief is accepted only for exact source and time without requesting generation',()=>{const api=load(),c=fakeContainer();let calls=0;api.mountResearchChat(c,{lookup:approved,...options,savedBrief:approved.savedBrief,requestBrief:()=>{calls++;}});assert.match(c.innerHTML,/history calls for caution/i);assert.match(c.innerHTML,/History pushes back/);assert.doesNotMatch(c.innerHTML.split('pp-desk-answer-body')[1].split('</section></div>')[0],/<details/);assert.equal(calls,0);const wrong=clone(approved.savedBrief);wrong.provenance.source_analysis_id='different';const other=fakeContainer();api.mountResearchChat(other,{lookup:approved,...options,savedBrief:wrong,requestBrief:()=>{calls++;}});assert.doesNotMatch(other.innerHTML,/history calls for caution/i);assert.equal(calls,0);});

test('history interactions select games, filter current season and reset chart and table',()=>{const api=load(),c=fakeContainer();api.mountResearchChat(c,{lookup:approved,...options});function click(attrs){const target={closest(){return this},hasAttribute(k){return Object.hasOwn(attrs,k)},getAttribute(k){return Object.hasOwn(attrs,k)?attrs[k]:null}};c.dispatchClick(target);}c.historyChange('2025-11-23');assert.match(c.innerHTML,/<option value="2025-11-23" selected>/);assert.match(c.innerHTML,/2025-11-23 · GB vs MIN/);click({'data-desk-sample':'current'});assert.match(c.innerHTML,/No stored games returned/);assert.match(c.innerHTML,/data-desk-reset/);click({'data-desk-reset':''});assert.match(c.innerHTML,/2025-12-28/);assert.match(c.innerHTML,/<svg/);});

test('history freshness identifies prior-season evidence without discarding its dated chart',()=>{
  const api=load(),data=clone(approved);
  data.history_freshness={status:'current_season_not_returned',expected_season:2026,latest_game_date:'2025-12-28'};
  const m=api.buildModel(data,0,options),html=api.render(m,0,'all','all','');
  assert.equal(m.logs.length,4);assert.equal(m.season,2026);
  assert.match(html,/No 2026 interceptions records were returned/);
  assert.match(html,/Latest returned game: 2025-12-28/);
  assert.match(html,/Prior-season history is shown below/);assert.match(html,/<svg/);
});
test('current verified NFL history uses the server season across the January boundary',()=>{
  const api=load(),data=clone(approved);
  data.checked_at='2027-01-10T12:00:00Z';
  data.game_logs=[{game_date:'2027-01-03',season:2026,team:'GB',opponent:'MIN',home_away:'home',passing_ints:1,passing_attempts:25}];
  data.history_freshness={status:'current_season_present',expected_season:2026,latest_game_date:'2027-01-03'};
  const m=api.buildModel(data,0,{now:'2027-01-10T12:00:00Z'}),html=api.render(m,0,'current','all','');
  assert.equal(m.season,2026);assert.equal(m.logs.length,1);
  assert.match(html,/2026 season: 1 returned interceptions records/);
  assert.doesNotMatch(html,/No 2026 interceptions records|Prior-season history is shown/);
});
test('restricted history does not masquerade as zero appearances or offer ineffective filters',()=>{
  const api=load(),data=clone(approved);data.props[0].detail='summary';
  data.history_freshness={status:'current_season_present',expected_season:2026,latest_game_date:'2026-10-25'};
  const m=api.buildModel(data,0,options),html=api.render(m,0,'all','all','');
  assert.equal(m.logs.length,0);assert.equal(m.historyFreshness,null);
  assert.match(html,/History is restricted in this preview/);
  assert.doesNotMatch(html,/0 appearances|data-desk-reset|data-desk-sample|2026-10-25/);
});
test('unknown and unavailable freshness cannot present old games as current-season evidence',()=>{
  const api=load(),data=clone(approved);let m=api.buildModel(data,0,options);
  assert.match(api.render(m,0,'all','all',''),/Current-season history coverage was not supplied/);
  data.history_freshness={status:'unavailable',expected_season:2026};m=api.buildModel(data,0,options);
  assert.match(api.render(m,0,'all','all',''),/Current-season coverage is unverified/);
});

test('Trae Young combined NBA markets render returned games with all sample and venue filters',()=>{
  const api=load(),data=clone(fixture);
  data.sport='nba';data.player={player_name:'Trae Young',team:'WAS'};
  data.checked_at='2026-11-16T12:00:00Z';
  data.props=[{...data.props[0],stat_type:'pts_asts',line:28.5},{...data.props[0],stat_type:'pts_rebs',line:22.5}];
  data.game_logs=[
    {game_date:'2026-11-14',season:2026,team:'WAS',opponent:'ATL',home_away:'home',minutes:32,pts_asts:30,pts_rebs:23},
    {game_date:'2026-11-12',season:2026,team:'WAS',opponent:'BOS',home_away:'away',minutes:28,pts_asts:0,pts_rebs:0}
  ];
  for(const index of [0,1]){
    const m=api.buildModel(data,index,{now:'2026-11-16T12:00:00Z'});
    assert.equal(m.logs.length,2);
    assert.equal(api.filteredHistory(m,'all','all').rows.length,2);
    assert.equal(api.filteredHistory(m,'current','all').rows.length,2);
    assert.equal(api.filteredHistory(m,'all','home').rows.length,1);
    assert.equal(api.filteredHistory(m,'all','away').rows.length,1);
    const html=api.render(m,index,'all','all','');
    assert.match(html,/All returned games.*2 appearances/);
    assert.doesNotMatch(html,/No stored games returned for this view/);
  }
});

test('NBA current season follows the October boundary through the spring',()=>{
  const api=load(),data=clone(fixture);data.sport='nba';
  data.checked_at='2027-04-10T12:00:00Z';data.props[0].stat_type='points';
  data.game_logs=[{game_date:'2027-04-08',season:2026,points:20,minutes:30}];
  const m=api.buildModel(data,0,{now:'2027-04-10T12:00:00Z'});
  assert.equal(m.season,2026);
  assert.equal(api.filteredHistory(m,'current','all').rows.length,1);
});

test('the request button and generated brief say plainly that the answer is AI written',async()=>{const api=load(),c=fakeContainer();let resolve;api.mountResearchChat(c,{lookup:boundFixture(),...options,requestBrief:()=>new Promise(r=>resolve=r)});assert.match(c.innerHTML,/>Get AI breakdown</);assert.doesNotMatch(c.innerHTML,/Generate analyst brief|not a newly generated LLM answer/);c.click();await flush();assert.match(c.innerHTML,/Writing your AI breakdown/);resolve(response());await flush();assert.match(c.innerHTML,/AI generated/);assert.match(c.innerHTML,/Written by AI/);});
test('auto brief loads once per selected record without a click and never retries a refusal',async()=>{const api=load(),c=fakeContainer();let calls=0;const desk=api.mountResearchChat(c,{lookup:boundFixture(),...options,autoBrief:true,requestBrief:async()=>{calls++;return {status:'unavailable'};}});await flush();assert.equal(calls,1);assert.match(c.innerHTML,/AI breakdown isn't available/);assert.doesNotMatch(c.innerHTML,/data-desk-generate/);c.historyChange('2026-09-21');await flush();assert.equal(calls,1);desk.destroy();});
test('auto brief stays off unless the page opts in',async()=>{const api=load(),c=fakeContainer();let calls=0;api.mountResearchChat(c,{lookup:boundFixture(),...options,requestBrief:async()=>{calls++;return response();}});await flush();assert.equal(calls,0);});
test('auto brief skips summary-only records that cannot be generated',async()=>{const api=load(),c=fakeContainer();let calls=0;api.mountResearchChat(c,{lookup:clone(fixture),...options,autoBrief:true,requestBrief:async()=>{calls++;return response();}});await flush();assert.equal(calls,0);});
test('the analyzer auto-loads only an opened line for real visitors and keeps crawlers out',()=>{const html=readFileSync(new URL('../analyzer/index.html',import.meta.url),'utf8');assert.match(html,/autoBrief: Number\.isInteger\(propIndex\) && !navigator\.webdriver && !\/bot\|crawl/);});

test('Ask Propeller opens with the question in More/Less words and lists only what was returned',()=>{
  const api=load(),m=api.buildModel(approved,0,options),html=api.render(m,0,'all','all','');
  assert.match(html,/class="pp-desk-ask"/);
  assert.match(html,/Is Malik Willis More or Less than <span class="pp-desk-num">0.5<\/span> interceptions\?/);
  assert.match(html,/Propeller looked up/);
  assert.match(html,/<li>4 recent games<\/li>/);
  assert.match(html,/<li>5 research signals<\/li>/);
  assert.match(html,/<li>Lines on 3 apps<\/li>/);
  assert.match(html,/<em>More<\/em> than/);
  assert.doesNotMatch(html,/pp-desk-result|Explore this prop|0 · UNDER/);
  const empty=clone(approved);empty.game_logs=[];empty.props=[{...empty.props[0],detail:'summary',signals:[],signal_summary:{},analyzed_at:null,platform:null}];
  const bare=api.render(api.buildModel(empty,0,options),0,'all','all','');
  assert.doesNotMatch(bare,/recent game|research signal|Lines on/);
});
test('the page names no AI provider or AI app anywhere in the result',async()=>{
  const api=load(),c=fakeContainer();let resolve;
  api.mountResearchChat(c,{lookup:approved,...options,savedBrief:approved.savedBrief});
  const pages=[c.innerHTML,api.render(api.buildModel(boundFixture(),0,options),0,'all','all','')];
  const d=fakeContainer();api.mountResearchChat(d,{lookup:boundFixture(),...options,requestBrief:()=>new Promise(r=>resolve=r)});d.click();await flush();pages.push(d.innerHTML);
  for(const html of pages)assert.doesNotMatch(html,/deepseek|openai|chatgpt|gpt-|claude|anthropic|gemini|grok|cursor|llama|mistral/i);
});
test('the writing state replaces the data summary until the answer arrives',async()=>{
  const api=load(),c=fakeContainer();let resolve;
  api.mountResearchChat(c,{lookup:boundFixture(),...options,requestBrief:()=>new Promise(r=>resolve=r)});
  c.click();await flush();
  assert.match(c.innerHTML,/pp-desk-typing/);assert.doesNotMatch(c.innerHTML,/data-desk-generate|Data summary/);
  resolve(response());await flush();
  assert.doesNotMatch(c.innerHTML,/pp-desk-typing/);assert.match(c.innerHTML,/From Propeller's own data/);
});
test('follow-ups are locked: a tap opens the signup panel with that question and never calls the model',async()=>{
  const api=load(),c=fakeContainer();let calls=0;
  api.mountResearchChat(c,{lookup:approved,...options,requestBrief:()=>{calls++;return new Promise(()=>{});}});
  assert.match(c.innerHTML,/Ask a follow-up/);
  assert.equal((c.innerHTML.match(/class="pp-desk-fu"/g)||[]).length,3);
  assert.doesNotMatch(c.innerHTML,/pp-desk-gate-note/);
  function tap(value){const target={closest(){return this},hasAttribute(k){return k==='data-desk-followup'},getAttribute(k){return k==='data-desk-followup'?value:null}};c.dispatchClick(target);}
  tap('1');
  assert.match(c.innerHTML,/pp-desk-gate-note/);
  assert.match(c.innerHTML,/Follow-up questions are for members/);
  assert.match(c.innerHTML,/<span>How does Malik Willis do at home versus on the road\?<\/span><i aria-hidden="true">/);
  assert.match(c.innerHTML,/data-desk-followup="1" aria-pressed="true"/);
  tap('custom');assert.match(c.innerHTML,/Ask anything about Malik Willis/);assert.match(c.innerHTML,/pp-desk-gate-note/);
  tap('nonsense');assert.doesNotMatch(c.innerHTML,/pp-desk-gate-note/);
  assert.equal(calls,0);
  assert.match(c.innerHTML,/href="https:\/\/app\.propellerpicks\.com\/signup" data-analytics-event="signup_click" data-cta-id="analyzer-desk-signup"/);
  assert.match(c.innerHTML,/href="\/mcp\/" data-analytics-event="research_cta_click" data-cta-id="analyzer-desk-mcp"/);
  assert.match(c.innerHTML,/7 days free, then \$15\/mo/);
  assert.match(c.innerHTML,/Card required\. Cancel anytime before day 7 and you won't be charged\./);
});
test('summary-only records still offer the complete-analysis claim inside the chat',()=>{
  const api=load(),data=clone(approved);data.props[0].detail='summary';
  const nodes={};const c={innerHTML:'',addEventListener(){},removeEventListener(){},contains:()=>true,querySelector(sel){if(sel==='[data-desk-claim-anchor]'&&/data-desk-claim-anchor/.test(this.innerHTML))return {insertAdjacentHTML:(where,html)=>{nodes.claim=html;}};return null;}};
  api.mountResearchChat(c,{lookup:data,...options,requestClaim:async()=>({status:'unavailable'})});
  assert.match(nodes.claim||'',/Open complete analysis/);
});

test('details the feed does not have are left out instead of shown as unknown',()=>{
  const api=load(),data=boundFixture();
  data.props.forEach(p=>{p.platform='unknown';p.period='unknown';p.variant='unknown';});
  const html=api.render(api.buildModel(data,0,options),0,'all','all','');
  assert.doesNotMatch(html,/unknown/i);
  assert.doesNotMatch(html,/App \/ period|Lines on 1 app/);
  Object.assign(data.props[0],{platform:'PrizePicks',period:'full_game',variant:'standard'});
  const named=api.render(api.buildModel(data,0,options),0,'all','all','');
  assert.match(named,/App: PrizePicks\. Period: full_game\. Line type: standard\./);
  assert.match(named,/<dt>App \/ period<\/dt><dd>PrizePicks \/ full_game<\/dd>/);
});
