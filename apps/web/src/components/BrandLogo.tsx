import {LocalizedContent} from "./LocalizedContent";
import logos from "../lib/brandLogos.json";
export function BrandLogo({make}:{make:string}){
 const key=make.toLowerCase().trim().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
 const aliases:Record<string,string>={mercedes:"mercedes-benz",vw:"volkswagen","landrover":"land-rover","rollsroyce":"rolls-royce"};
 const src=(logos as Record<string,string>)[aliases[key]??key];
 return <LocalizedContent>{src?<img className="brand-logo" src={src} alt="" width={96} height={64} loading="lazy"/>:<span className="brand-logo brand-logo-fallback" aria-hidden="true">{make.slice(0,2).toUpperCase()}</span>}</LocalizedContent>;
}
