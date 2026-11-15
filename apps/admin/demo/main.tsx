import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {SourceInventory} from '../src/SourceInventory';
import {ImportRules} from '../src/ImportRules';
import type {RuleSeed} from '../src/automation';
import {statuses} from '../src/api';
import {createDemoModel,installDemoApi} from './model.mjs';
import '../src/styles.css';
import '../src/dealer-workspace.css';
import './preview.css';
const model=createDemoModel();installDemoApi(model);
const user={username:'Synthetic preview',role:'OWNER' as const};
const noop=()=>{};
function App(){
 const [tab,setTab]=useState('inventory'),[seed,setSeed]=useState<RuleSeed>(),[epoch,setEpoch]=useState(0);
 function navigate(value:string){setTab(value);setSeed(undefined);}
 const published=model.snapshot().inventory.filter((v:any)=>v.publicListingId);
 return <div className="shell"><aside><a className="brand" href="#">AUTO<span>1</span></a><p className="demo-sidebar-copy">Dealer platform<br/>Original application UI</p><nav className="primary-navigation" aria-label="Preview sections">{[['inventory','წყაროს მარაგი'],['rules','ავტომატიზაცია'],['published','გამოქვეყნებული']].map(([id,label])=><button key={id} className={tab===id?'active':''} onClick={()=>navigate(id)}>{label}</button>)}</nav><div className="demo-sidebar-copy demo-links"><a href="https://github.com/uchajanashia/auto1-dealer-platform">Source & full local setup ↗</a><p>No account or real auction connection.</p></div></aside><main><header className="topbar"><span>Dealer workspace</span><strong>SYNTHETIC PREVIEW</strong></header><div className="demo-note"><strong>რეალური აპის ორი სამუშაო მოდული · გამოგონილი მონაცემები</strong><p>This browser demo uses the original inventory and automation components. Changes run in memory and reset on reload. Authentication, MySQL, imports, audit and scheduling run only in the full local app.</p><p>სცადეთ: გაფილტრეთ Toyota → გამოაქვეყნეთ მანქანა → შექმენით წესი და ნახეთ შედეგი. გამონაკლისი ბლოკავს ავტომატურ გამოქვეყნებას.</p></div><div className="workspace" key={epoch}>{tab==='inventory'?<SourceInventory user={user} onExpired={noop} onPublished={()=>setEpoch(v=>v+1)} onListings={()=>setTab('published')} onAutomate={value=>{setSeed(value);setTab('rules');}}/>:tab==='rules'?<ImportRules key={JSON.stringify(seed)} user={user} onExpired={noop} seed={seed} onDirtyChange={noop}/>:<section><div className="heading"><div><h1>გამოქვეყნებული მანქანები</h1><p>Preview projection of publication state. The complete listing editor and Next.js storefront are in the local app.</p></div></div><div className="table-wrap"><table><thead><tr><th>ავტომობილი</th><th>ფასი</th><th>მდგომარეობა</th><th>საცდელი ლოტი</th></tr></thead><tbody>{published.map((v:any)=><tr key={v.id}><td><strong>{v.title}</strong></td><td>{Number(v.price).toLocaleString()} {v.currency}</td><td><span className={'badge '+v.publicationStatus.toLowerCase()}>{statuses[v.publicationStatus as keyof typeof statuses]}</span></td><td>{v.externalListingId}</td></tr>)}</tbody></table></div></section>}</div></main></div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
