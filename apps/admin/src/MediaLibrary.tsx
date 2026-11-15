import { useEffect, useState } from "react";
import { ApiError, get, message } from "./api";
import { dateLabel } from "./manheim";
import "./media-library.css";

type OrphanPage={items:{id:string;uploadedAt:string;fullAvailable:boolean;thumbnailAvailable:boolean}[];total:number;page:number;size:number;totalAssets:number;linkedAssets:number};
const pageSize=20;
export function MediaLibrary({onExpired}:{onExpired:()=>void}){
  const [page,setPage]=useState(0),[revision,setRevision]=useState(0),[data,setData]=useState<OrphanPage|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(""),[copied,setCopied]=useState("");
  useEffect(()=>{
    const abort=new AbortController();setLoading(true);setError("");setCopied("");setData(null);
    get<OrphanPage>(`/api/v1/admin/media/orphans?page=${page}&size=${pageSize}`,abort.signal)
      .then(value=>{if(!abort.signal.aborted)setData(value);})
      .catch(problem=>{if(!abort.signal.aborted){if(problem instanceof ApiError&&problem.status===401)onExpired();else setError(message(problem));}})
      .finally(()=>{if(!abort.signal.aborted)setLoading(false);});
    return()=>abort.abort();
  },[page,revision,onExpired]);
  async function copy(url:string){
    try{await navigator.clipboard.writeText(new URL(url,window.location.origin).href);setCopied(url);}
    catch{setError("ბმული ავტომატურად ვერ დაკოპირდა. მონიშნეთ და ხელით დააკოპირეთ მისამართი.");}
  }
  return <section className="media-library">
    <div className="heading"><div><h1>მედიაბიბლიოთეკა</h1><p>ატვირთული ფოტოები და განცხადებებთან მათი კავშირი.</p></div><button className="secondary" type="button" disabled={loading} onClick={()=>setRevision(value=>value+1)}>განახლება ↻</button></div>
    {error&&<p className="notice error" role="alert">{error}</p>}
    {!data&&loading&&<p role="status">მედიის სია იტვირთება…</p>}
    {data&&<><dl className="media-library-summary"><div><dt>ატვირთული ფოტოები</dt><dd>{data.totalAssets.toLocaleString("en-US")}</dd></div><div><dt>განცხადებაზე მიბმული</dt><dd>{data.linkedAssets.toLocaleString("en-US")}</dd></div><div><dt>მიბმის გარეშე</dt><dd>{data.total.toLocaleString("en-US")}</dd></div></dl>
      <p className="media-library-note">მიბმის გარეშე ფოტო შეიძლება იყოს ჯერ შეუნახავი ატვირთვა. აქედან არაფერია წასაშლელი; თუ ფოტო საჭირო განცხადებას აკლია, მისი ბმული დააკოპირეთ და განცხადების ფოტოგალერეაში დაამატეთ.</p>
      {loading&&!data.items.length?<p role="status">იტვირთება…</p>:data.items.length?<ul className="media-orphan-list">{data.items.map(item=>{const url=`/api/v1/media/${item.id}`;return <li key={item.id}>{item.thumbnailAvailable?<img src={url+"?size=thumb"} alt="ატვირთული ფოტო" loading="lazy"/>:<span className="media-orphan-missing" role="img" aria-label="ესკიზის ფაილი ვერ მოიძებნა">ფოტოს ესკიზი არ არის</span>}<div className="media-orphan-details"><strong>{item.fullAvailable?"განცხადებას არ უკავშირდება":"სრული ფოტო ვერ მოიძებნა"}</strong><span>ატვირთულია: {dateLabel(item.uploadedAt)}</span>{!item.thumbnailAvailable&&<span>ესკიზის ფაილი ვერ მოიძებნა.</span>}<code>{url}</code></div><button type="button" className="secondary" disabled={!item.fullAvailable} title={!item.fullAvailable?"სრული ფოტო ფაილურ საცავში ვერ მოიძებნა":""} onClick={()=>void copy(url)}>{copied===url?"დაკოპირდა ✓":"ბმულის კოპირება"}</button></li>;})}</ul>:<p className="media-library-empty">მიბმის გარეშე ფოტოები არ არის.</p>}
      <div className="pagination"><span>{data.total.toLocaleString("en-US")} ფოტო</span><div><button type="button" className="secondary" disabled={loading||page===0} onClick={()=>setPage(value=>value-1)}>← წინა</button><span>{page+1}</span><button type="button" className="secondary" disabled={loading||(page+1)*pageSize>=data.total} onClick={()=>setPage(value=>value+1)}>შემდეგი →</button></div></div>
    </>}
  </section>;
}
