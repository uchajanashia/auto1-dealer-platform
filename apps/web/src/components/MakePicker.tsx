"use client";
import {LocalizedContent} from "./LocalizedContent";
import {SelectPicker} from "./SelectPicker";
export function MakePicker({value,choices,onChange}:{value:string;choices:string[];onChange:(value:string)=>void}){return <LocalizedContent><SelectPicker name="make" label="მარკა" value={value} options={[...new Set([...choices,...(value?[value]:[])])].map(value=>({value,label:value}))} placeholder="ყველა მარკა" onChange={onChange} logos/></LocalizedContent>;}
