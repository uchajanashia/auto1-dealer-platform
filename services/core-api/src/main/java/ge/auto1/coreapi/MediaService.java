package ge.auto1.coreapi;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.*;
import java.nio.file.*;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.Semaphore;
import javax.imageio.*;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.core.io.*;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@Service @Profile({"database","infrastructure"})
class MediaService {
    private final JdbcTemplate db;private final Path root;private final Semaphore decoders=new Semaphore(2);
    MediaService(JdbcTemplate db,Environment env){this.db=db;root=Path.of(env.getProperty("MEDIA_DIRECTORY",".tools/media")).toAbsolutePath().normalize();}
    record Uploaded(String url,String thumbnailUrl){}
    record Orphan(String id,Instant uploadedAt,boolean fullAvailable,boolean thumbnailAvailable){}
    record OrphanPage(List<Orphan> items,long total,int page,int size,long totalAssets,long linkedAssets){}
    Uploaded upload(MultipartFile file){
        if(file.isEmpty()||file.getSize()>10*1024*1024)throw new ApiProblem(413,"MEDIA_TOO_LARGE","Use a photo up to 10 MiB.");
        if(!decoders.tryAcquire())throw new ApiProblem(429,"RATE_LIMITED","Image processing is busy.");
        String id=UUID.randomUUID().toString();Path full=root.resolve(id+".jpg"),thumb=root.resolve(id+"-thumb.jpg");
        try(InputStream bytes=file.getInputStream();var input=ImageIO.createImageInputStream(bytes)){
            var readers=ImageIO.getImageReaders(input);if(!readers.hasNext())throw invalid();
            ImageReader reader=readers.next();BufferedImage source;
            try{
                reader.setInput(input,true,true);String format=reader.getFormatName();
                if(!Set.of("JPEG","JPG","PNG").contains(format.toUpperCase(Locale.ROOT)))throw invalid();
                int width=reader.getWidth(0),height=reader.getHeight(0);
                if(width<1||height<1||(long)width*height>24_000_000)throw new ApiProblem(413,"MEDIA_TOO_LARGE","Use a photo up to 24 megapixels.");
                source=reader.read(0);if(source==null)throw invalid();
            }finally{reader.dispose();}
            Files.createDirectories(root);
            write(source,2048,full);write(source,360,thumb);source.flush();
            db.update("INSERT INTO media_asset(id) VALUES(?)",id);
            return new Uploaded(ImageGallery.PREFIX+id,ImageGallery.PREFIX+id+"?size=thumb");
        }catch(ApiProblem failure){cleanup(full,thumb);throw failure;}
        catch(IOException failure){cleanup(full,thumb);throw invalid();}
        catch(RuntimeException failure){cleanup(full,thumb);throw failure;}
        finally{decoders.release();}
    }
    private static void write(BufferedImage source,int max,Path output)throws IOException{
        double ratio=Math.min(1,(double)max/Math.max(source.getWidth(),source.getHeight()));
        BufferedImage result=new BufferedImage(Math.max(1,(int)(source.getWidth()*ratio)),Math.max(1,(int)(source.getHeight()*ratio)),BufferedImage.TYPE_INT_RGB);
        Graphics2D g=result.createGraphics();try{g.setColor(Color.WHITE);g.fillRect(0,0,result.getWidth(),result.getHeight());g.setRenderingHint(RenderingHints.KEY_INTERPOLATION,RenderingHints.VALUE_INTERPOLATION_BICUBIC);g.drawImage(source,0,0,result.getWidth(),result.getHeight(),null);}finally{g.dispose();}
        try(OutputStream stream=Files.newOutputStream(output,StandardOpenOption.CREATE_NEW)){if(!ImageIO.write(result,"jpeg",stream))throw new IOException("No image writer");}finally{result.flush();}
    }
    private static void cleanup(Path... files){for(Path file:files)try{Files.deleteIfExists(file);}catch(IOException ignored){}}
    private static ApiProblem invalid(){return new ApiProblem(400,"INVALID_MEDIA","Upload a valid JPEG or PNG photo.");}
    Resource read(String id,String size,boolean staff){
        if(ImageGallery.mediaId(ImageGallery.PREFIX+id)==null||!Set.of("full","thumb").contains(size))throw missing();
        long count=staff?db.queryForObject("SELECT COUNT(*) FROM media_asset WHERE id=?",Long.class,id):db.queryForObject("SELECT COUNT(*) FROM listing_media m JOIN public_listing p ON p.id=m.listing_id WHERE m.media_id=? AND p.publication_state='PUBLISHED'",Long.class,id);
        if(count==0&&!staff)count=db.queryForObject("SELECT COUNT(*) FROM site_content_media WHERE media_id=? AND kind='image'",Long.class,id);
        Path path=root.resolve(id+(size.equals("thumb")?"-thumb":"")+".jpg");
        if(count==0||!Files.isRegularFile(path))throw missing();return new FileSystemResource(path);
    }
    OrphanPage orphans(int page,int size){
        if(page<0||page>100_000||size<1||size>50)throw new ApiProblem(400,"INVALID_PAGE","Invalid media page.");
        long total=db.queryForObject("SELECT COUNT(*) FROM media_asset a WHERE NOT EXISTS (SELECT 1 FROM listing_media m WHERE m.media_id=a.id) AND NOT EXISTS (SELECT 1 FROM site_content_media c WHERE c.media_id=a.id)",Long.class);
        long totalAssets=db.queryForObject("SELECT COUNT(*) FROM media_asset",Long.class);
        long linkedAssets=db.queryForObject("SELECT COUNT(*) FROM media_asset a WHERE EXISTS (SELECT 1 FROM listing_media m WHERE m.media_id=a.id) OR EXISTS (SELECT 1 FROM site_content_media c WHERE c.media_id=a.id)",Long.class);
        int offset=Math.multiplyExact(page,size);
        List<Orphan> items=db.query("SELECT a.id,a.created_at FROM media_asset a WHERE NOT EXISTS (SELECT 1 FROM listing_media m WHERE m.media_id=a.id) AND NOT EXISTS (SELECT 1 FROM site_content_media c WHERE c.media_id=a.id) ORDER BY a.created_at DESC,a.id LIMIT ? OFFSET ?",
            (r,n)->{String id=r.getString("id");return new Orphan(id,r.getTimestamp("created_at").toInstant(),Files.isRegularFile(root.resolve(id+".jpg")),Files.isRegularFile(root.resolve(id+"-thumb.jpg")));},size,offset);
        return new OrphanPage(items,total,page,size,totalAssets,linkedAssets);
    }
    private static ApiProblem missing(){return new ApiProblem(404,"NOT_FOUND","Photo not found.");}
}

@RestController @Profile({"database","infrastructure"})
class MediaController {
    private final MediaService media;private final SiteContentService content;MediaController(MediaService media,SiteContentService content){this.media=media;this.content=content;}
    @GetMapping("/api/v1/admin/media/orphans") MediaService.OrphanPage orphans(@RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="20") int size){return media.orphans(page,size);}
    @PostMapping(value="/api/v1/admin/media",consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    ResponseEntity<MediaService.Uploaded> upload(@RequestParam("file") MultipartFile file){return ResponseEntity.status(201).cacheControl(CacheControl.noStore()).body(media.upload(file));}
    @GetMapping("/api/v1/media/{id}")
    ResponseEntity<Resource> read(@PathVariable String id,@RequestParam(defaultValue="full") String size,@RequestParam(required=false)String preview,Authentication actor){
        boolean staff=actor!=null&&actor.getAuthorities().stream().anyMatch(a->Set.of("ROLE_OWNER","ROLE_ADMIN","ROLE_MANAGER","ROLE_ANALYST").contains(a.getAuthority()));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.IMAGE_JPEG).header("X-Content-Type-Options","nosniff").body(media.read(id,size,staff||content.previewUses(preview,"/api/v1/media/"+id)));
    }
}
