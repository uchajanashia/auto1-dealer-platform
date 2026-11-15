package ge.auto1.coreapi;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:sitecontent;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1","spring.datasource.username=sa","spring.datasource.password=","spring.datasource.driver-class-name=org.h2.Driver","spring.session.jdbc.cleanup-cron=-"})
@ActiveProfiles("database") @AutoConfigureMockMvc
class SiteContentTest {
    static {if(System.getProperty("os.name").startsWith("Windows"))System.setProperty("jdk.net.unixdomain.tmpdir",java.nio.file.Path.of(System.getProperty("java.io.tmpdir"),"auto1-no-unix-"+UUID.randomUUID()).toString());}
    @Autowired MockMvc http;@Autowired ObjectMapper json;@Autowired JdbcTemplate db;@Autowired SiteContentService service;
    @BeforeEach void reset(){db.update("DELETE FROM site_content_history WHERE revision>1");db.update("DELETE FROM site_content_media");db.update("UPDATE site_content SET values_json='{}',revision=1 WHERE id=1");db.update("DELETE FROM audit_log WHERE action='SITE_CONTENT_PUBLISH'");}
    static final java.nio.file.Path mediaRoot;
    static {try{mediaRoot=java.nio.file.Files.createTempDirectory("auto1-site-controls-");}catch(java.io.IOException ex){throw new java.io.UncheckedIOException(ex);}}
    @org.springframework.test.context.DynamicPropertySource static void media(org.springframework.test.context.DynamicPropertyRegistry registry){registry.add("MEDIA_DIRECTORY",()->mediaRoot.toString());}
    String payload(Map<String,String> values,long revision)throws Exception{return json.writeValueAsString(Map.of("values",values,"revision",revision));}
    @Test void publicDefaultsAndPrivateEditingPermissions()throws Exception{
        http.perform(get("/api/v1/site-content")).andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store")).andExpect(jsonPath("$.values.positioning").value("დაუზიანებელი ავტომობილების პირველი აუქციონი საქართველოში")).andExpect(jsonPath("$.revision").value(1)).andExpect(jsonPath("$.fields").doesNotExist());
        http.perform(get("/api/v1/admin/site-content")).andExpect(status().isUnauthorized());
        http.perform(get("/api/v1/admin/site-content").with(user("analyst").roles("ANALYST"))).andExpect(status().isForbidden());
        http.perform(get("/api/v1/admin/site-content").with(user("manager").roles("MANAGER"))).andExpect(status().isOk()).andExpect(jsonPath("$.fields").isArray());
        String body=payload(service.read().values(),1);
        http.perform(put("/api/v1/admin/site-content").with(user("owner").roles("OWNER")).contentType("application/json").content(body)).andExpect(status().isForbidden());
        http.perform(put("/api/v1/admin/site-content").with(user("manager").roles("MANAGER")).with(csrf()).contentType("application/json").content(body)).andExpect(status().isForbidden());
    }
    @Test void publishingIsVersionedVisibleAndAudited()throws Exception{
        var values=new LinkedHashMap<>(service.read().values());values.put("home.title","შემოწმებული სათაური");values.put("company.email","PUBLIC@Example.com");
        String body=payload(values,1);
        http.perform(put("/api/v1/admin/site-content").with(user("owner").roles("OWNER")).with(csrf()).contentType("application/json").content(body)).andExpect(status().isOk()).andExpect(jsonPath("$.revision").value(2));
        assertEquals("public@example.com",service.read().values().get("company.email"));assertEquals("შემოწმებული სათაური",service.read().values().get("home.title"));
        http.perform(put("/api/v1/admin/site-content").with(user("owner").roles("OWNER")).with(csrf()).contentType("application/json").content(body)).andExpect(status().isConflict());
        assertEquals(1,db.queryForObject("SELECT COUNT(*) FROM audit_log WHERE action='SITE_CONTENT_PUBLISH' AND actor='owner' AND entity_revision=2",Integer.class));
    }
    @Test void unsafeOrUnsupportedContentDoesNotChangePublishedValues()throws Exception{
        var invalid=List.of(Map.entry("positioning","<script>alert(1)</script>"),Map.entry("company.facebook","javascript:alert(1)"),Map.entry("company.facebook","https://facebook.com.evil.example/page"),Map.entry("company.whatsapp","https://wa.me/995500110111?text=unexpected"),Map.entry("company.latitude","91"),Map.entry("company.longitude","NaN"),Map.entry("company.email","bad-address"),Map.entry("company.phone","letters"),Map.entry("home.title","x".repeat(141)));
        for(var entry:invalid){var values=new LinkedHashMap<>(service.read().values());values.put(entry.getKey(),entry.getValue());http.perform(put("/api/v1/admin/site-content").with(user("admin").roles("ADMIN")).with(csrf()).contentType("application/json").content(payload(values,1))).andExpect(status().isBadRequest());}
        var values=new LinkedHashMap<>(service.read().values());values.put("arbitrary.html","unexpected");http.perform(put("/api/v1/admin/site-content").with(user("admin").roles("ADMIN")).with(csrf()).contentType("application/json").content(payload(values,1))).andExpect(status().isBadRequest());
        assertEquals(1,service.read().revision());assertEquals(0,db.queryForObject("SELECT COUNT(*) FROM audit_log WHERE action='SITE_CONTENT_PUBLISH'",Integer.class));
    }
    @Test void concurrentEditorsCannotOverwriteEachOther()throws Exception{
        var first=new LinkedHashMap<>(service.read().values());first.put("home.title","პირველი ცვლილება");var second=new LinkedHashMap<>(first);second.put("home.title","მეორე ცვლილება");
        try(var pool=Executors.newFixedThreadPool(2)){
            Callable<Integer> a=()->http.perform(put("/api/v1/admin/site-content").with(user("owner").roles("OWNER")).with(csrf()).contentType("application/json").content(payload(first,1))).andReturn().getResponse().getStatus();
            Callable<Integer> b=()->http.perform(put("/api/v1/admin/site-content").with(user("admin").roles("ADMIN")).with(csrf()).contentType("application/json").content(payload(second,1))).andReturn().getResponse().getStatus();
            var results=pool.invokeAll(List.of(a,b));assertEquals(Set.of(200,409),Set.of(results.get(0).get(),results.get(1).get()));
        }
        assertEquals(2,service.read().revision());assertEquals(1,db.queryForObject("SELECT COUNT(*) FROM audit_log WHERE action='SITE_CONTENT_PUBLISH'",Integer.class));
    }

    @Test void previewIsPrivateVersionedAndDoesNotPublish()throws Exception{
        var values=new LinkedHashMap<>(service.read().values());values.put("home.title","Private preview title");values.put("home.why.enabled","false");
        String body=payload(values,1);
        http.perform(post("/api/v1/admin/site-content/preview").with(user("manager").roles("MANAGER")).with(csrf()).contentType("application/json").content(body)).andExpect(status().isForbidden());
        http.perform(post("/api/v1/admin/site-content/preview").with(user("admin").roles("ADMIN")).contentType("application/json").content(body)).andExpect(status().isForbidden());
        var response=http.perform(post("/api/v1/admin/site-content/preview").with(user("admin").roles("ADMIN")).with(csrf()).contentType("application/json").content(body)).andExpect(status().isOk()).andReturn().getResponse();
        String token=json.readTree(response.getContentAsString()).path("token").asText();assertEquals(64,token.length());
        http.perform(get("/api/v1/site-content/preview/"+token)).andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store")).andExpect(header().string("X-Robots-Tag","noindex, nofollow")).andExpect(jsonPath("$.values['home.title']").value("Private preview title")).andExpect(jsonPath("$.values['home.why.enabled']").value("false"));
        assertNotEquals("Private preview title",service.read().values().get("home.title"));assertEquals(1,service.read().revision());
        http.perform(get("/api/v1/site-content/preview/invalid")).andExpect(status().isNotFound());
        service.update(new SiteContentService.Update(service.read().values(),1L),"admin");
        http.perform(post("/api/v1/admin/site-content/preview").with(user("admin").roles("ADMIN")).with(csrf()).contentType("application/json").content(body)).andExpect(status().isConflict());
    }
    @Test void togglesMediaAndPageMetadataAreStrictAndHistorical()throws Exception{
        var values=new LinkedHashMap<>(service.read().values());
        http.perform(get("/api/v1/admin/site-content").with(user("admin").roles("ADMIN"))).andExpect(status().isOk()).andExpect(jsonPath("$.fields[0].pages").isArray());
        for(var entry:List.of(Map.entry("home.why.enabled","yes"),Map.entry("media.performance.desktop.image","javascript:alert(1)"),Map.entry("media.performance.desktop.video","https://example.com/script.js"),Map.entry("media.performance.desktop.image","/assets/../private.jpg"),Map.entry("media.performance.desktop.image","/api/v1/media/00000000-0000-0000-0000-000000000000"))){
            var bad=new LinkedHashMap<>(values);bad.put(entry.getKey(),entry.getValue());assertThrows(ApiProblem.class,()->service.preview(new SiteContentService.Update(bad,1L)));
        }
        values.put("media.performance.desktop.video","");values.put("home.why.enabled","false");values.put("media.performance.desktop.image","https://images.example.com/cover.webp");
        var saved=service.update(new SiteContentService.Update(values,1L),"admin");assertEquals(2,saved.revision());assertEquals("false",saved.values().get("home.why.enabled"));assertEquals("",service.snapshot(2).values().get("media.performance.desktop.video"));
    }
    @Test void uploadedSitePhotosAndVideosArePrivateUntilPreviewOrPublicationAndRangesWork()throws Exception{
        var image=new java.awt.image.BufferedImage(4,4,java.awt.image.BufferedImage.TYPE_INT_RGB);var out=new java.io.ByteArrayOutputStream();javax.imageio.ImageIO.write(image,"png",out);
        String imageResponse=http.perform(multipart("/api/v1/admin/media").file(new org.springframework.mock.web.MockMultipartFile("file","photo.png","image/png",out.toByteArray())).with(user("admin").roles("ADMIN")).with(csrf())).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String imageURL=json.readTree(imageResponse).path("url").asText();
        byte[] video=new byte[128];video[3]=24;video[4]='f';video[5]='t';video[6]='y';video[7]='p';
        var file=new org.springframework.mock.web.MockMultipartFile("file","clip.mp4","video/mp4",video);
        http.perform(multipart("/api/v1/admin/site-videos").file(file).with(user("manager").roles("MANAGER")).with(csrf())).andExpect(status().isForbidden());
        http.perform(multipart("/api/v1/admin/site-videos").file(new org.springframework.mock.web.MockMultipartFile("file","bad.mp4","video/mp4","not a movie".getBytes())).with(user("admin").roles("ADMIN")).with(csrf())).andExpect(status().isBadRequest());
        String videoResponse=http.perform(multipart("/api/v1/admin/site-videos").file(file).with(user("admin").roles("ADMIN")).with(csrf())).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String videoURL=json.readTree(videoResponse).path("url").asText();
        http.perform(get(imageURL)).andExpect(status().isNotFound());http.perform(get(videoURL)).andExpect(status().isNotFound());
        var values=new LinkedHashMap<>(service.read().values());values.put("media.performance.desktop.image",imageURL);values.put("media.performance.desktop.video",videoURL);
        var ticket=service.preview(new SiteContentService.Update(values,1L));
        http.perform(get(imageURL).param("preview",ticket.token())).andExpect(status().isOk()).andExpect(content().contentType("image/jpeg"));
        http.perform(get(videoURL).param("preview",ticket.token()).header("Range","bytes=0-15")).andExpect(status().isPartialContent()).andExpect(header().string("Content-Range","bytes 0-15/128"));
        http.perform(get(videoURL).param("preview","invalid")).andExpect(status().isNotFound());
        service.update(new SiteContentService.Update(values,1L),"admin");
        http.perform(get(imageURL)).andExpect(status().isOk());http.perform(get(videoURL).header("Range","bytes=16-31")).andExpect(status().isPartialContent());
        values.put("media.performance.desktop.image","");values.put("media.performance.desktop.video","");service.update(new SiteContentService.Update(values,2L),"admin");
        http.perform(get(imageURL)).andExpect(status().isNotFound());http.perform(get(videoURL)).andExpect(status().isNotFound());
    }
    @Test void newlyManagedHeadingsInheritPreviouslySavedCopy(){
        db.update("UPDATE site_content SET values_json=? WHERE id=1","{\"positioning\":\"Existing company headline\",\"detailed_text_hand_i2\":\"Existing introduction\"}");
        assertEquals("Existing company headline",service.read().values().get("about.title"));assertEquals("Existing introduction",service.read().values().get("services.intro"));assertEquals("Existing introduction",service.read().values().get("about.intro"));
    }
}
