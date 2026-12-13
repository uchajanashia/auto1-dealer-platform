import {LocalizedContent} from "../../../components/LocalizedContent";
import Link from "next/link";
export default function NotFound(){return <LocalizedContent>{<section className="container catalog"><h1>ავტომობილი ვერ მოიძებნა</h1><p>განცხადება შესაძლოა აღარ იყოს გამოქვეყნებული.</p><Link href="/search">← კატალოგში დაბრუნება</Link></section>}</LocalizedContent>;}
