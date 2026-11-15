package ge.auto1.coreapi;

import java.io.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.Semaphore;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.core.io.*;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController @Profile({"database","infrastructure"})
class SiteVideoController {
    private final JdbcTemplate db;private final Path root;private final SiteContentService content;private final Semaphore uploads=new Semaphore(2);
    SiteVideoController(JdbcTemplate db,Environment env,SiteContentService content){this.db=db;this.content=content;root=Path.of(env.getProperty("MEDIA_DIRECTORY",".tools/media")).toAbsolutePath().normalize();}
    record Uploaded(String url){}
    @PostMapping(value="/api/v1/admin/site-videos",consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    ResponseEntity<Uploaded> upload(@RequestParam("file") MultipartFile file){
        if(file.isEmpty()||file.getSize()>100L*1024*1024)throw new ApiProblem(413,"VIDEO_TOO_LARGE","Use an MP4 or WebM up to 100 MiB.");
        if(!uploads.tryAcquire())throw new ApiProblem(429,"RATE_LIMITED","Video uploads are busy.");
        Path saved=null;
        try(BufferedInputStream input=new BufferedInputStream(file.getInputStream())){
            input.mark(32);byte[] head=input.readNBytes(16);input.reset();
            String extension;
            if(head.length>=12&&head[4]=='f'&&head[5]=='t'&&head[6]=='y'&&head[7]=='p')extension="mp4";
            else if(head.length>=4&&(head[0]&255)==0x1a&&(head[1]&255)==0x45&&(head[2]&255)==0xdf&&(head[3]&255)==0xa3)extension="webm";
            else throw new ApiProblem(400,"INVALID_VIDEO","Upload an MP4 or WebM video.");
            String id=UUID.randomUUID().toString();Files.createDirectories(root);saved=root.resolve(id+"."+extension);Files.copy(input,saved);
            db.update("INSERT INTO site_video(id,content_type,extension,size_bytes) VALUES(?,?,?,?)",id,"video/"+extension,extension,file.getSize());
            return ResponseEntity.status(201).cacheControl(CacheControl.noStore()).body(new Uploaded("/api/v1/site-videos/"+id));
        }catch(IOException ex){if(saved!=null)try{Files.deleteIfExists(saved);}catch(IOException ignored){}throw new ApiProblem(400,"INVALID_VIDEO","Video could not be saved.");}
        catch(RuntimeException ex){if(saved!=null)try{Files.deleteIfExists(saved);}catch(IOException ignored){}throw ex;}
        finally{uploads.release();}
    }
    @GetMapping("/api/v1/site-videos/{id}")
    ResponseEntity<Resource> read(@PathVariable String id,@RequestParam(required=false)String preview,Authentication actor){
        if(!id.matches("[a-f0-9-]{36}"))throw missing();
        boolean staff=actor!=null&&actor.getAuthorities().stream().anyMatch(a->Set.of("ROLE_OWNER","ROLE_ADMIN","ROLE_MANAGER").contains(a.getAuthority()));
        if(!staff&&!content.previewUses(preview,"/api/v1/site-videos/"+id)&&db.queryForObject("SELECT COUNT(*) FROM site_content_media WHERE media_id=? AND kind='video'",Long.class,id)==0)throw missing();
        var rows=db.queryForList("SELECT extension,content_type FROM site_video WHERE id=?",id);if(rows.isEmpty())throw missing();
        Path file=root.resolve(id+"."+rows.getFirst().get("extension"));if(!Files.isRegularFile(file))throw missing();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.parseMediaType((String)rows.getFirst().get("content_type"))).header("X-Content-Type-Options","nosniff").header("Accept-Ranges","bytes").body(new FileSystemResource(file));
    }
    private static ApiProblem missing(){return new ApiProblem(404,"NOT_FOUND","Video not found.");}
}
