import { useEffect, useRef, useState } from "react";
import { ApiError, get, Listing, ListingInput, PriceType, TransportTariff, message, mutate } from "./api";
import { MediaEditor } from "./MediaEditor";
import "./listing-pricing.css";

type OwnerMarkupPolicy={enabled:boolean;markupFixed:string;markupPercent:string;currency:string|null;revision:number};

export function ListingForm({listing, onClose, onSaved, onExpired, canApplyPricingRule,canManageTransportTariffs}: {
  listing: Listing | null; onClose: () => void; onSaved: () => void; onExpired: () => void; canApplyPricingRule:boolean;canManageTransportTariffs:boolean;
}) {
  const [current, setCurrent] = useState(listing);
  const [images,setImages]=useState<string[]>(listing?.imageUrls??(listing?.imageUrl?[listing.imageUrl]:[]));
  const [uploading,setUploading]=useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [markupPolicy,setMarkupPolicy]=useState<OwnerMarkupPolicy|null>(null),[policyLoading,setPolicyLoading]=useState(false),[policyError,setPolicyError]=useState(""),[policyApplied,setPolicyApplied]=useState(false);
  const [transportTariffs,setTransportTariffs]=useState<TransportTariff[]>([]),[tariffLoading,setTariffLoading]=useState(false),[tariffError,setTariffError]=useState(""),[tariffApplied,setTariffApplied]=useState(false),[selectedInlandTariff,setSelectedInlandTariff]=useState(""),[selectedOceanTariff,setSelectedOceanTariff]=useState("");
  const formRef=useRef<HTMLFormElement>(null);
  const [quoteConfirmed,setQuoteConfirmed]=useState(listing?.pricing?.confirmed??false);
  const [confirmationCleared,setConfirmationCleared]=useState(false);
  function invalidateQuoteConfirmation(){
    if(quoteConfirmed)setConfirmationCleared(true);
    setQuoteConfirmed(false);
  }
  function handleFormChange(event:React.SyntheticEvent<HTMLFormElement>){
    setPolicyApplied(false);setTariffApplied(false);
    const field=event.target;
    if(!(field instanceof HTMLInputElement||field instanceof HTMLSelectElement||field instanceof HTMLTextAreaElement))return;
    if(["price","currency","priceType","cost_currency","cost_sourcePrice","cost_markupFixed","cost_markupPercent","cost_inlandTransport","cost_oceanTransport","cost_insurance","cost_customs","cost_otherFees","cost_route"].includes(field.name))invalidateQuoteConfirmation();
  }
  useEffect(()=>{
    if(listing||!canApplyPricingRule)return;
    const abort=new AbortController();setPolicyLoading(true);setPolicyError("");
    get<OwnerMarkupPolicy>("/api/v1/admin/pricing-policy",abort.signal).then(value=>{if(!abort.signal.aborted)setMarkupPolicy(value);}).catch(err=>{if(!abort.signal.aborted){if(err instanceof ApiError&&err.status===401)onExpired();else setPolicyError(message(err));}}).finally(()=>{if(!abort.signal.aborted)setPolicyLoading(false);});
    return()=>abort.abort();
  },[listing,canApplyPricingRule,onExpired]);
  useEffect(()=>{
    if(!canManageTransportTariffs)return;
    const abort=new AbortController();setTariffLoading(true);setTariffError("");
    get<TransportTariff[]>("/api/v1/admin/transport-tariffs",abort.signal).then(value=>{if(!abort.signal.aborted)setTransportTariffs(value.filter(item=>item.active));}).catch(err=>{if(!abort.signal.aborted){if(err instanceof ApiError&&err.status===401)onExpired();else setTariffError(message(err));}}).finally(()=>{if(!abort.signal.aborted)setTariffLoading(false);});
    return()=>abort.abort();
  },[canManageTransportTariffs,onExpired]);
  function applyMarkupPolicy(){
    const form=formRef.current;if(!form||!markupPolicy?.enabled)return;
    const fields=form.elements;
    const fixed=fields.namedItem("cost_markupFixed"),percent=fields.namedItem("cost_markupPercent"),costCurrency=fields.namedItem("cost_currency"),listingCurrency=fields.namedItem("currency");
    if(!(fixed instanceof HTMLInputElement)||!(percent instanceof HTMLInputElement)||!(costCurrency instanceof HTMLSelectElement)||!(listingCurrency instanceof HTMLSelectElement))return;
    const listUnit=listingCurrency.value.toUpperCase(),costUnit=costCurrency.value.toUpperCase(),ruleUnit=(markupPolicy.currency??"").toUpperCase();
    if(listUnit&&costUnit&&listUnit!==costUnit){setPolicyError("განცხადებისა და ხარჯების ვალუტა ერთმანეთს უნდა ემთხვეოდეს.");return;}
    if(ruleUnit&&((listUnit&&ruleUnit!==listUnit)||(costUnit&&ruleUnit!==costUnit))){setPolicyError(`დანამატის წესი ${ruleUnit}-შია. აირჩიეთ იგივე ვალუტა ან შეცვალეთ მფლობელის წესი.`);return;}
    const unit=ruleUnit||costUnit||listUnit;
    if(!unit){setPolicyError("ჯერ აირჩიეთ განცხადების ან ხარჯების ვალუტა.");return;}
    if((fixed.value!==markupPolicy.markupFixed||percent.value!==markupPolicy.markupPercent)&&
      !window.confirm("მფლობელის დანამატის წესი ჩაანაცვლებს ამ ფორმაში არსებულ ფიქსირებულ და პროცენტულ დანამატს. გაგრძელდეს?"))return;
    if(fixed.value!==markupPolicy.markupFixed||percent.value!==markupPolicy.markupPercent||costCurrency.value!==(costUnit||unit))invalidateQuoteConfirmation();
    fixed.value=markupPolicy.markupFixed;percent.value=markupPolicy.markupPercent;costCurrency.value=costUnit||unit;setPolicyError("");setPolicyApplied(true);
  }
  function applyTransportTariffs(){
    const form=formRef.current;if(!form)return;
    const fields=form.elements;const route=fields.namedItem("cost_route"),costCurrency=fields.namedItem("cost_currency"),listingCurrency=fields.namedItem("currency"),inland=fields.namedItem("cost_inlandTransport"),ocean=fields.namedItem("cost_oceanTransport");
    if(!(route instanceof HTMLInputElement)||!(costCurrency instanceof HTMLSelectElement)||!(listingCurrency instanceof HTMLSelectElement)||!(inland instanceof HTMLInputElement)||!(ocean instanceof HTMLInputElement))return;
    const chosen=[transportTariffs.find(item=>item.id===selectedInlandTariff),transportTariffs.find(item=>item.id===selectedOceanTariff)].filter((item):item is TransportTariff=>Boolean(item));
    if(!chosen.length){setTariffError("აირჩიეთ მინიმუმ ერთი ტრანსპორტირების ტარიფი.");return;}
    if(new Set(chosen.map(item=>item.route.normalize("NFKC").toLocaleLowerCase())).size>1){setTariffError("სახმელეთო და საზღვაო ტარიფები ერთსა და იმავე მარშრუტს უნდა ეკუთვნოდეს.");return;}
    if(new Set(chosen.map(item=>item.currency)).size>1){setTariffError("არჩეულ ტარიფებს ერთი და იგივე ვალუტა უნდა ჰქონდეს.");return;}
    const unit=chosen[0].currency,existingUnit=(costCurrency.value||listingCurrency.value).toUpperCase();
    if(existingUnit&&existingUnit!==unit){setTariffError(`არჩეული ტარიფი ${unit}-შია. ხარჯების ვალუტაც ${unit} უნდა იყოს.`);return;}
    const nextRoute=chosen[0].route,routeChanged=route.value.trim()!==nextRoute;
    const nextInland=selectedInlandTariff?chosen.find(item=>item.component==="INLAND")?.amount:undefined,nextOcean=selectedOceanTariff?chosen.find(item=>item.component==="OCEAN")?.amount:undefined;
    const costChanged=Boolean((nextInland!==undefined&&inland.value!==nextInland)||(nextOcean!==undefined&&ocean.value!==nextOcean));
    if((routeChanged&&route.value.trim())||costChanged){if(!window.confirm("არჩეული დადასტურებული ტარიფი ჩაანაცვლებს ფორმაში მარშრუტს ან ტრანსპორტირების თანხას. გაგრძელდეს?"))return;}
    if(routeChanged||costChanged||costCurrency.value!==unit)invalidateQuoteConfirmation();
    route.value=nextRoute;costCurrency.value=unit;if(nextInland!==undefined)inland.value=nextInland;if(nextOcean!==undefined)ocean.value=nextOcean;
    setTariffError("");setTariffApplied(true);
  }
  async function reload() {
    if (!current || !window.confirm("განახლება შევსებულ ცვლილებებს ჩაანაცვლებს. გააგრძელებთ?")) return;
    setBusy(true);
    try { const value=await get<Listing>("/api/v1/admin/listings/" + encodeURIComponent(current.id));setCurrent(value);setImages(value.imageUrls??(value.imageUrl?[value.imageUrl]:[]));setQuoteConfirmed(value.pricing?.confirmed??false);setConfirmationCleared(false); setFormKey(k => k + 1); setConflict(false); setError(""); }
    catch (err) { if (err instanceof ApiError && err.status === 401) onExpired(); else setError(message(err)); }
    finally { setBusy(false); }
  }
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();if(uploading)return; setError(""); setBusy(true);
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? "").trim();
    const payload: ListingInput = {
      title:text("title"),make:text("make"),model:text("model"),year:text("year") ? Number(text("year")) : null,
      price:text("price") || null,currency:text("currency").toUpperCase() || null,
      mileageKm:text("mileageKm") ? Number(text("mileageKm")) : null,
      fuelType:text("fuelType"),transmission:text("transmission"),location:text("location"),
      description:text("description"),imageUrl:images[0]??null,imageUrls:images,
      driveType:text("driveType"),videoUrl:text("videoUrl"),priceType:text("priceType") as PriceType,
      specifications:{vin:text("vin")||null,engine:text("engine")||null,engineDisplacement:text("engineDisplacement")||null,exteriorColor:text("exteriorColor")||null,interiorColor:text("interiorColor")||null,condition:text("condition")||null,conditionGrade:text("conditionGrade")||null,cylinders:text("cylinders")?Number(text("cylinders")):null,doors:text("doors")?Number(text("doors")):null,driveType:text("driveType")||null,features:text("features").split(/\r?\n/).map(v=>v.trim()).filter(Boolean)},
      pricing:{sourcePrice:text("cost_sourcePrice")||null,currency:text("cost_currency")||null,markupFixed:text("cost_markupFixed")||null,markupPercent:text("cost_markupPercent")||null,inlandTransport:text("cost_inlandTransport")||null,oceanTransport:text("cost_oceanTransport")||null,insurance:text("cost_insurance")||null,customs:text("cost_customs")||null,otherFees:text("cost_otherFees")||null,confirmed:data.get("cost_confirmed")==="on",route:text("cost_route")||null,notes:text("cost_notes")||null},
    };
    if (payload.price !== null && payload.currency === null) {
      setError("ფასთან ერთად აირჩიეთ ვალუტა."); setBusy(false); return;
    }
    if(payload.videoUrl){
      try{const video=new URL(payload.videoUrl);if(!["https:","http:"].includes(video.protocol)||video.username||video.password||!video.hostname||!/\.(mp4|webm)$/i.test(video.pathname))throw new Error();}
      catch{setError("მიუთითეთ MP4 ან WebM ვიდეოს პირდაპირი ბმული.");setBusy(false);return;}
    }
    try {
      await mutate<Listing>("/api/v1/admin/listings" + (current ? "/" + encodeURIComponent(current.id) : ""),
        current ? "PUT" : "POST", current ? {...payload,revision:current.revision} : payload);
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onExpired();
      else { setError(message(err)); setConflict(err instanceof ApiError && err.status === 409); }
    } finally { setBusy(false); }
  }
  return <section className="editor">
    <div className="heading"><div><h1>{current ? "ავტომობილის რედაქტირება" : "ავტომობილის დამატება"}</h1><p>{current ? "შეინახეთ მანქანის მონაცემები." : "ახალი მანქანა შეინახება მონახაზად. გამოქვეყნება ცალკე მოქმედებაა."}</p></div>
      <button className="secondary" onClick={onClose} disabled={busy||uploading}>← სიაში დაბრუნება</button></div>
    {error && <div className="notice error" role="alert">{error}{conflict && <button onClick={reload} disabled={busy}>მონაცემების განახლება</button>}</div>}
    <form key={formKey} ref={formRef} onInput={handleFormChange} onChange={handleFormChange} onSubmit={save} className="vehicle-form">
      <fieldset disabled={busy||uploading}><legend>ავტომობილის მონაცემები</legend><div className="form-grid">
        <label className="full">სათაური *<input name="title" required maxLength={200} defaultValue={current?.title} placeholder="მაგ. Toyota Camry 2022" /></label>
        <label>მარკა<input name="make" maxLength={80} defaultValue={current?.make} /></label>
        <label>მოდელი<input name="model" maxLength={80} defaultValue={current?.model} /></label>
        <label>წელი<input name="year" type="number" min={1900} max={2100} defaultValue={current?.year ?? ""} /></label>
        <label>გარბენი, კმ<input name="mileageKm" type="number" min={0} max={2147483647} step={1} defaultValue={current?.mileageKm ?? ""} /></label>
        <label>ფასი<input name="price" inputMode="decimal" pattern="(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?" maxLength={15} defaultValue={current?.price ?? ""} placeholder="მაგ. 15000.00" /></label>
        <label>ვალუტა<select name="currency" defaultValue={current?.currency ?? ""}><option value="">არ არის მითითებული</option>{current?.currency && !["USD","GEL","EUR"].includes(current.currency) && <option value={current.currency}>{current.currency}</option>}<option value="USD">USD</option><option value="GEL">GEL</option><option value="EUR">EUR</option></select></label>
        <label>ფასის ტიპი<select name="priceType" defaultValue={current?.priceType??"UNKNOWN"}><option value="UNKNOWN">დასაზუსტებელი</option><option value="FIXED">ფიქსირებული ფასი</option><option value="BUY_NOW">Buy Now</option><option value="CURRENT_BID">მიმდინარე ფსონი — არა საბოლოო ფასი</option><option value="ESTIMATE">სავარაუდო ფასი</option></select></label>
        <label>საწვავი<input name="fuelType" maxLength={40} defaultValue={current?.fuelType} list="fuels" /><datalist id="fuels"><option value="ბენზინი" /><option value="დიზელი" /><option value="ჰიბრიდი" /><option value="ელექტრო" /></datalist></label>
        <label>ტრანსმისია<input name="transmission" maxLength={40} defaultValue={current?.transmission} list="transmissions" /><datalist id="transmissions"><option value="ავტომატური" /><option value="მექანიკური" /></datalist></label>
        <label>წამყვანი თვლები<input name="driveType" maxLength={40} defaultValue={current?.driveType??""} list="drive-types" placeholder="მაგ. AWD"/><datalist id="drive-types"><option value="AWD"/><option value="4WD"/><option value="FWD"/><option value="RWD"/></datalist></label>
        <label className="full">მდებარეობა<input name="location" maxLength={120} defaultValue={current?.location} /></label>
        <label>VIN<input name="vin" maxLength={17} minLength={11} defaultValue={current?.specifications?.vin??""}/></label>
        <label>ძრავი<input name="engine" maxLength={160} defaultValue={current?.specifications?.engine??""}/></label>
        <label>ძრავის მოცულობა (ერთეულით)<input name="engineDisplacement" maxLength={60} placeholder="მაგ. 2.0 L" defaultValue={current?.specifications?.engineDisplacement??""}/></label>
        <label>მანქანის ფერი<input name="exteriorColor" maxLength={80} defaultValue={current?.specifications?.exteriorColor??""}/></label>
        <label>სალონის ფერი<input name="interiorColor" maxLength={80} defaultValue={current?.specifications?.interiorColor??""}/></label>
        <label>ცილინდრები<input name="cylinders" type="number" min={1} max={24} defaultValue={current?.specifications?.cylinders??""}/></label>
        <label>კარები<input name="doors" type="number" min={1} max={10} defaultValue={current?.specifications?.doors??""}/></label>
        <label>წყაროს მდგომარეობის შეფასება<input name="conditionGrade" maxLength={40} defaultValue={current?.specifications?.conditionGrade??""}/></label>
        <label className="full">მდგომარეობის აღწერა<textarea name="condition" rows={3} maxLength={500} defaultValue={current?.specifications?.condition??""}/></label>
        <label className="full">კომპლექტაცია — თითო პუნქტი ახალ ხაზზე<textarea name="features" rows={4} maxLength={7260} defaultValue={current?.specifications?.features?.join("\n")??""}/><small>შეავსეთ მხოლოდ დადასტურებული მახასიათებლები.</small></label>
        <MediaEditor images={images} onChange={setImages} disabled={busy||uploading} onBusy={setUploading} onExpired={onExpired}/>
        <label className="full">ავტომობილის ვიდეო<input name="videoUrl" type="url" maxLength={2048} defaultValue={current?.videoUrl??""} placeholder="https://.../vehicle.mp4"/><small>MP4 ან WebM ვიდეოს პირდაპირი ბმული. ვიდეო მომხმარებლის არჩევით ჩაირთვება.</small></label>
        <label className="full">აღწერა<textarea name="description" rows={6} maxLength={10000} defaultValue={current?.description} /></label>
      </div></fieldset>
      <fieldset disabled={busy||uploading}><legend>ფასის შემადგენლობა და ტრანსპორტირება</legend><p>ერთი გამოთვლა — ერთი ვალუტა. უცნობი ხარჯი დატოვეთ ცარიელი; 0 ნიშნავს, რომ ეს ხარჯი არ არის. ეს გამოთვლა განცხადების ფასს ავტომატურად არ ცვლის.</p>
        {!current&&canApplyPricingRule&&<div className="markup-rule-apply" role="group" aria-label="მფლობელის დანამატის წესი">
          <div><strong>მფლობელის დანამატი</strong><small>{policyLoading?"მოწმდება წესი…":policyError?policyError:markupPolicy?.enabled?`${markupPolicy.markupFixed} ${markupPolicy.currency??""} + ${markupPolicy.markupPercent}% · გამოიყენება მხოლოდ ამ ახალ მონახაზზე`:"წესი გამორთულია; ავტომატური დანამატი არ ემატება."}</small></div>
          {markupPolicy?.enabled&&<button type="button" className="secondary" disabled={policyLoading||Boolean(policyError)} onClick={applyMarkupPolicy}>დანამატის წესის გამოყენება</button>}
        </div>}
        {policyApplied&&<p className="markup-rule-applied" role="status">მფლობელის დანამატი შეივსო ამ ახალ მონახაზში. ცვლილება შეინახება მხოლოდ მანქანის შენახვის შემდეგ.</p>}
        {canManageTransportTariffs&&<div className="markup-rule-apply transport-tariff-apply" role="group" aria-label="შენახული ტრანსპორტირების ტარიფები"><div><strong>შენახული ტარიფის გამოყენება</strong><small>{tariffLoading?"იტვირთება…":tariffError||`შენახულია ${transportTariffs.length} აქტიური დადასტურებული ტარიფი. ახალ ხარჯში გადასატანად აირჩიეთ მარშრუტი და ტიპი.`}</small></div><div className="transport-tariff-pickers"><label>სახმელეთო<select value={selectedInlandTariff} disabled={tariffLoading} onChange={e=>setSelectedInlandTariff(e.target.value)}><option value="">არ გამოიყენო</option>{transportTariffs.filter(item=>item.component==="INLAND").map(item=><option key={item.id} value={item.id}>{item.route} · {item.amount} {item.currency}</option>)}</select></label><label>საზღვაო<select value={selectedOceanTariff} disabled={tariffLoading} onChange={e=>setSelectedOceanTariff(e.target.value)}><option value="">არ გამოიყენო</option>{transportTariffs.filter(item=>item.component==="OCEAN").map(item=><option key={item.id} value={item.id}>{item.route} · {item.amount} {item.currency}</option>)}</select></label><button type="button" className="secondary" disabled={tariffLoading||!selectedInlandTariff&&!selectedOceanTariff} onClick={applyTransportTariffs}>ტარიფის გამოყენება</button></div>{tariffApplied&&<small className="transport-tariff-applied" role="status">ტარიფი ამ მონახაზში ჩაიწერა. გადაამოწმეთ გამოთვლა და მანქანა ცალკე შეინახეთ.</small>}</div>}
        <a className="text-link" href="https://auto1.187.127.89.94.sslip.io/calculator" target="_blank" rel="noopener noreferrer">არსებული CRM-ის ტრანსპორტირების კალკულატორი ↗</a><div className="form-grid">
        <label>გამოთვლის ვალუტა<select name="cost_currency" defaultValue={current?.pricing?.currency??current?.currency??""}><option value="">აირჩიეთ</option>{[...new Set(["USD","GEL","EUR",current?.currency??""].filter(Boolean))].map(c=><option key={c}>{c}</option>)}</select></label>
        {([['sourcePrice','შესყიდვის ფასი'],['markupFixed','დანამატი — თანხა'],['markupPercent','დანამატი — % (შესყიდვის ფასიდან)'],['inlandTransport','შიდა ტრანსპორტირება'],['oceanTransport','საზღვაო ტრანსპორტირება'],['insurance','დაზღვევა'],['customs','განბაჟება / გადასახადები'],['otherFees','სხვა ხარჯები']] as const).map(([key,label])=><label key={key}>{label}<input name={'cost_'+key} inputMode="decimal" maxLength={15} pattern="(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?" defaultValue={current?.pricing?.[key]??""}/></label>)}
        <label className="full">მარშრუტი<input name="cost_route" maxLength={200} defaultValue={current?.pricing?.route??""}/></label>
        <label className="full">საჯარო შენიშვნა გამოთვლაზე<textarea name="cost_notes" maxLength={1000} rows={3} defaultValue={current?.pricing?.notes??""}/></label>
        {confirmationCleared&&<p className="full quote-confirmation-cleared" role="status">ფასი, ხარჯი ან მარშრუტი შეიცვალა. გადამოწმების მონიშვნა მოიხსნა; ახალი თანხების შემოწმების შემდეგ მონიშნეთ ხელახლა.</p>}
        <label className="full"><span><input name="cost_confirmed" type="checkbox" checked={quoteConfirmed} onChange={event=>{setQuoteConfirmed(event.target.checked);setConfirmationCleared(false);}}/> ყველა ხარჯი გადამოწმებულია</span><small>მოითხოვს ფიქსირებულ / Buy Now ფასს, შესყიდვის თანხას და ყველა ხარჯის შევსებას; მიმდინარე ფსონი ვერ იქნება დადასტურებული საბოლოო ფასი.</small></label>
      </div></fieldset>
      <div className="form-footer"><span>* აუცილებელი ველი</span><button className="primary" type="submit" disabled={busy || uploading || conflict}>{uploading?"ფოტოები იტვირთება…":busy ? "ინახება…" : "შენახვა"}</button></div>
    </form>
  </section>;
}


