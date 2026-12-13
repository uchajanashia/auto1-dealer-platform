"use client";
import {LocalizedContent} from "./LocalizedContent";
import {useState} from "react";
import {company,companyLinks} from "../lib/company";
export function LocationMap({address=company.address,mapUrl=companyLinks.map,embedUrl=companyLinks.mapEmbed}:{address?:string;mapUrl?:string;embedUrl?:string}){const [open,setOpen]=useState(false);return <LocalizedContent><section className="location-map" aria-labelledby="map-heading"><div><h2 id="map-heading">გვეწვიეთ</h2><p>{address}</p><a className="text-link" href={mapUrl} target="_blank" rel="noopener noreferrer">მარშრუტი Google Maps-ში ↗</a></div>{open?<iframe src={embedUrl} title={"AUTO1 — "+address} loading="lazy" allowFullScreen referrerPolicy="no-referrer-when-downgrade"/>:<button className="map-load" onClick={()=>setOpen(true)}><span aria-hidden="true">↗</span>რუკის ჩვენება<small>Google Maps</small></button>}</section></LocalizedContent>;}
