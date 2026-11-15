package ge.auto1.coreapi;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.*;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.*;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.*;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.web.filter.OncePerRequestFilter;

@Configuration
@Profile({"database","infrastructure"})
class DatabaseSecurityConfiguration {
    @Bean PasswordEncoder passwords() { return new BCryptPasswordEncoder(12); }
    @Bean UserDetailsService users(JdbcTemplate db) {
        return name -> db.query("SELECT username,password_hash,role,enabled FROM app_user WHERE username=?",
            (rs,n) -> User.withUsername(rs.getString(1)).password(rs.getString(2)).roles(rs.getString(3))
                .disabled(!rs.getBoolean(4)).build(), name).stream().findFirst()
                .orElseThrow(() -> new UsernameNotFoundException("Invalid credentials"));
    }
    @Bean ApplicationRunner ownerBootstrap(JdbcTemplate db, PasswordEncoder passwords, Environment env, PlatformTransactionManager tx) {
        return args -> new TransactionTemplate(tx).executeWithoutResult(status -> {
            db.queryForObject("SELECT id FROM bootstrap_guard WHERE id=1 FOR UPDATE",Integer.class);
            if (db.queryForObject("SELECT COUNT(*) FROM app_user",Long.class) != 0) return;
            String name=env.getProperty("AUTO1_BOOTSTRAP_USERNAME","");
            String password=env.getProperty("AUTO1_BOOTSTRAP_PASSWORD","");
            if(name.isEmpty() && password.isEmpty()) return;
            if(!name.matches("[A-Za-z0-9@._+-]{3,100}") || password.length()<12 || password.getBytes(StandardCharsets.UTF_8).length>72)
                throw new IllegalStateException("Bootstrap credentials require a valid username and a password of at least 12 characters, at most 72 UTF-8 bytes.");
            db.update("INSERT INTO app_user(id,username,password_hash,role,enabled) VALUES(?,?,?,'OWNER',TRUE)",
                UUID.randomUUID().toString(),name,passwords.encode(password));
        });
    }
    @Bean SecurityFilterChain databaseSecurity(HttpSecurity http, ObjectMapper mapper) throws Exception {
        LoginThrottle throttle = new LoginThrottle(mapper);
        return http
            .authorizeHttpRequests(auth -> auth
                .requestMatchers(HttpMethod.POST,"/api/v1/enquiries","/api/v1/subscriptions","/api/v1/site-statistics/visit").permitAll()
                .requestMatchers(HttpMethod.GET,"/api/v1/site-statistics","/api/v1/site-content").permitAll()
                .requestMatchers(HttpMethod.GET,"/api/v1/site-content/preview/*","/api/v1/site-videos/*").permitAll()
                .requestMatchers(HttpMethod.POST,"/api/v1/admin/site-content/preview","/api/v1/admin/site-videos").hasAnyRole("OWNER","ADMIN")
                .requestMatchers(HttpMethod.GET,"/api/v1/admin/site-content","/api/v1/admin/site-content/history","/api/v1/admin/site-content/history/**").hasAnyRole("OWNER","ADMIN","MANAGER")
                .requestMatchers(HttpMethod.PUT,"/api/v1/admin/site-content").hasAnyRole("OWNER","ADMIN")
                .requestMatchers(HttpMethod.GET,"/api/v1/admin/pricing-policy").hasRole("OWNER")
                .requestMatchers(HttpMethod.PUT,"/api/v1/admin/pricing-policy").hasRole("OWNER")
                .requestMatchers(HttpMethod.GET,"/api/v1/admin/transport-tariffs").hasAnyRole("OWNER","ADMIN")
                .requestMatchers(HttpMethod.POST,"/api/v1/admin/transport-tariffs").hasAnyRole("OWNER","ADMIN")
                .requestMatchers(HttpMethod.PUT,"/api/v1/admin/transport-tariffs/*").hasAnyRole("OWNER","ADMIN")
                .requestMatchers(HttpMethod.POST,"/api/v1/admin/sources/manheim/runs/*/stop","/api/v1/admin/sources/manheim/runs/*/retry").hasAnyRole("OWNER","ADMIN")
                .requestMatchers("/api/v1/admin/enquiries","/api/v1/admin/enquiries/**","/api/v1/admin/subscriptions").hasAnyRole("OWNER","ADMIN","MANAGER")
                .requestMatchers(HttpMethod.GET,"/api/v1/media/*").permitAll()
                .requestMatchers(HttpMethod.POST,"/api/v1/admin/media").hasAnyRole("OWNER","ADMIN","MANAGER")
                .requestMatchers(HttpMethod.GET,"/api/v1/admin/media/orphans").hasAnyRole("OWNER","ADMIN","MANAGER")
                .requestMatchers(HttpMethod.GET,"/actuator/health","/actuator/health/**","/api/v1/catalog","/api/v1/catalog/*","/api/v1/auth/csrf").permitAll()
                .requestMatchers("/api/v1/auth/login").permitAll()
                .requestMatchers("/api/v1/auth/me","/api/v1/auth/logout").authenticated()
                .requestMatchers(HttpMethod.PUT,"/api/v1/admin/sources/manheim/credential").hasRole("OWNER")
                .requestMatchers(HttpMethod.POST,"/api/v1/admin/sources/manheim/connect","/api/v1/admin/sources/manheim/disconnect").hasRole("OWNER")
                .requestMatchers(HttpMethod.POST,"/api/v1/admin/sources/manheim/browser-reconnect","/api/v1/admin/sources/manheim/browser-reconnect/complete").hasRole("OWNER")
                .requestMatchers(HttpMethod.PUT,"/api/v1/admin/sources/manheim/schedule").hasAnyRole("OWNER","ADMIN")
                .requestMatchers(HttpMethod.GET,"/api/v1/admin/import-rules","/api/v1/admin/import-rules/*").hasAnyRole("OWNER","ADMIN","MANAGER","ANALYST")
                .requestMatchers(HttpMethod.GET,"/api/v1/admin/source-listings/*/automation").hasAnyRole("OWNER","ADMIN","MANAGER","ANALYST")
                .requestMatchers("/api/v1/admin/import-rules","/api/v1/admin/import-rules/**").hasAnyRole("OWNER","ADMIN")
                .requestMatchers(HttpMethod.POST,"/api/v1/admin/source-listings/bulk").hasAnyRole("OWNER","ADMIN","MANAGER")
                .requestMatchers(HttpMethod.POST,"/api/v1/admin/source-listings/search").hasAnyRole("OWNER","ADMIN","MANAGER","ANALYST")
                .requestMatchers(HttpMethod.POST,"/api/v1/admin/sources/manheim/sync").hasAnyRole("OWNER","ADMIN")
                .requestMatchers(HttpMethod.GET,"/api/v1/admin/sources/manheim","/api/v1/admin/sources/manheim/runs","/api/v1/admin/sources/manheim/runs/*","/api/v1/admin/source-listings","/api/v1/admin/source-listings/*").hasAnyRole("OWNER","ADMIN","MANAGER","ANALYST")
                .requestMatchers(HttpMethod.POST,"/api/v1/admin/source-listings/*/publish").hasAnyRole("OWNER","ADMIN","MANAGER")
                .requestMatchers(HttpMethod.GET,"/api/v1/admin/listings","/api/v1/admin/listings/**").hasAnyRole("OWNER","ADMIN","MANAGER","ANALYST")
                .requestMatchers(HttpMethod.POST,"/api/v1/admin/listings/search").hasAnyRole("OWNER","ADMIN","MANAGER","ANALYST")
                .requestMatchers("/api/v1/admin/listings","/api/v1/admin/listings/**").hasAnyRole("OWNER","ADMIN","MANAGER")
                .anyRequest().denyAll())
            .requestCache(cache -> cache.disable())
            .sessionManagement(session -> session.sessionFixation(fixation -> fixation.changeSessionId()))
            .formLogin(login -> login.loginProcessingUrl("/api/v1/auth/login")
                .successHandler((req,res,auth) -> {
                    throttle.clear(req.getRemoteAddr());
                    write(mapper,res,200,AuthController.identity(auth));
                })
                .failureHandler((req,res,error) -> write(mapper,res,401,ApiProblem.body("INVALID_CREDENTIALS","Invalid username or password."))))
            .logout(logout -> logout.logoutUrl("/api/v1/auth/logout").invalidateHttpSession(true).clearAuthentication(true)
                .deleteCookies("SESSION","JSESSIONID").logoutSuccessHandler((req,res,auth) -> res.setStatus(204)))
            .exceptionHandling(errors -> errors
                .authenticationEntryPoint((req,res,e) -> write(mapper,res,401,ApiProblem.body("AUTH_REQUIRED","Sign in to continue.")))
                .accessDeniedHandler((req,res,e) -> write(mapper,res,403,ApiProblem.body("ACCESS_DENIED","Action not permitted or CSRF token invalid."))))
            .addFilterBefore(throttle,UsernamePasswordAuthenticationFilter.class)
            .build();
    }
    static void write(ObjectMapper mapper,HttpServletResponse response,int status,Object body) throws IOException {
        response.setStatus(status); response.setContentType("application/json"); response.setCharacterEncoding("UTF-8");
        mapper.writeValue(response.getWriter(),body);
    }
    /** Single-instance bounded local throttling; replace with shared limiter before horizontal scaling. */
    static final class LoginThrottle extends OncePerRequestFilter {
        private final Map<String,Window> attempts=new HashMap<>();
        private final ObjectMapper mapper;
        private record Window(long start,int count) {}
        LoginThrottle(ObjectMapper mapper) {this.mapper=mapper;}
        synchronized boolean allow(String ip) {
            long now=Clock.systemUTC().millis();
            attempts.entrySet().removeIf(e -> now-e.getValue().start()>=60_000);
            Window current=attempts.get(ip);
            if(current==null) {if(attempts.size()>=1024)return false; attempts.put(ip,new Window(now,1));return true;}
            if(current.count()>=10)return false;
            attempts.put(ip,new Window(current.start(),current.count()+1));return true;
        }
        synchronized void clear(String ip) {attempts.remove(ip);}
        @Override protected void doFilterInternal(HttpServletRequest req,HttpServletResponse res,FilterChain chain) throws ServletException,IOException {
            if(req.getMethod().equals("POST") && req.getServletPath().equals("/api/v1/auth/login") && !allow(req.getRemoteAddr())) {
                res.setHeader("Retry-After","60");write(mapper,res,429,ApiProblem.body("RATE_LIMITED","Too many sign-in attempts. Try again later."));return;
            }
            chain.doFilter(req,res);
        }
    }
}
