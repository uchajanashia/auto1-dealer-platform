package ge.auto1.connectormanheim;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;
import org.springframework.context.annotation.*;
import org.springframework.core.env.Environment;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.filter.OncePerRequestFilter;
@Configuration @Profile({"database","infrastructure"})
class InternalSecurity {
    @Bean InMemoryUserDetailsManager users(){return new InMemoryUserDetailsManager();}
    @Bean SecurityFilterChain internal(HttpSecurity http,Environment env)throws Exception {
        String secret=env.getProperty("MANHEIM_SERVICE_KEY","");
        return http.sessionManagement(s->s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .csrf(c->c.ignoringRequestMatchers("/internal/v1/manheim/**"))
            .authorizeHttpRequests(a->a.requestMatchers("/actuator/health","/actuator/health/**").permitAll()
                .requestMatchers("/internal/v1/manheim/**").hasRole("SERVICE").anyRequest().denyAll())
            .exceptionHandling(e->e.authenticationEntryPoint((req,res,ex)->{res.setStatus(401);res.setContentType("application/json");res.getWriter().write("{\"code\":\"SERVICE_AUTH_REQUIRED\"}");}))
            .addFilterBefore(new OncePerRequestFilter(){
                @Override protected void doFilterInternal(HttpServletRequest req,HttpServletResponse res,FilterChain chain)throws ServletException,IOException{
                    String supplied=req.getHeader("X-Service-Key");
                    if(secret.length()>=32 && supplied!=null && MessageDigest.isEqual(secret.getBytes(StandardCharsets.UTF_8),supplied.getBytes(StandardCharsets.UTF_8))){
                        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken("core-api",null,List.of(new SimpleGrantedAuthority("ROLE_SERVICE"))));
                    }
                    chain.doFilter(req,res);
                }
            },UsernamePasswordAuthenticationFilter.class).build();
    }
}
