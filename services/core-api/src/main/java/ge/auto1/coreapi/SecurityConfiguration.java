package ge.auto1.coreapi;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;
@Configuration
@org.springframework.context.annotation.Profile("standalone")
class SecurityConfiguration {
 @Bean InMemoryUserDetailsManager users() { return new InMemoryUserDetailsManager(); }
 @Bean SecurityFilterChain security(HttpSecurity http) throws Exception {
  return http.authorizeHttpRequests(auth -> auth.requestMatchers("/actuator/health", "/actuator/health/**", "/api/v1/catalog", "/api/v1/catalog/*").permitAll().anyRequest().denyAll())
   .exceptionHandling(errors -> errors.authenticationEntryPoint((req,res,e) -> res.sendError(401))).build();
 }
}
