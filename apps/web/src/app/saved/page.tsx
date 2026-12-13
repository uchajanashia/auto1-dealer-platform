import {SavedList} from "../../components/Saved";
import {getLocale} from "../../lib/requestLocale";
export async function generateMetadata(){
 return {title:{ka:"შენახული",en:"Saved",ru:"Сохранённое"}[await getLocale()],robots:{index:false,follow:false}};
}
export const dynamic="force-dynamic";
export default function Saved(){return <SavedList/>;}
