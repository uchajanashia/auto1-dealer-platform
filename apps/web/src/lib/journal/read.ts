import {cache} from "react";
import {getSiteContent} from "../siteContent";
import {getLocale} from "../requestLocale";
import {journalStories} from "./stories";
import {readBulletins} from "./updates";
export const getJournal=cache(async()=>{
  const [content,locale,news]=await Promise.all([getSiteContent(),getLocale(),readBulletins()]);
  return journalStories(locale,content.values,news);
});
