package com.interviewpad;

import java.net.URI;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.Arrays;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.env.EnvironmentPostProcessor;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;

/**
 * Accepts DATABASE_URL in either JDBC form or the provider's "postgresql://user:pass@host/db?..." form
 * (as copied from Neon, Render, Heroku...) and turns it into the Spring datasource properties.
 */
public class DatabaseUrlPostProcessor implements EnvironmentPostProcessor {

    /** Result of normalising a database URL; username/password are null when the URL did not carry them. */
    public record Resolved(String jdbcUrl, String username, String password) {}

    public static Resolved normalize(String raw) {
        String url = raw.trim().replaceAll("^[\"']+|[\"']+$", "").trim();
        if (url.startsWith("jdbc:")) return new Resolved(dropUnsupported(url), null, null);
        if (url.startsWith("postgres://") || url.startsWith("postgresql://")) {
            URI u = URI.create(url);
            String user = null, pass = null;
            if (u.getUserInfo() != null) {
                String[] up = u.getUserInfo().split(":", 2);
                user = up[0];
                pass = up.length > 1 ? up[1] : null;
            }
            String jdbc = "jdbc:postgresql://" + u.getHost() + (u.getPort() > 0 ? ":" + u.getPort() : "") + u.getRawPath();
            if (u.getRawQuery() != null) jdbc += "?" + u.getRawQuery();
            return new Resolved(dropUnsupported(jdbc), user, pass);
        }
        return new Resolved(url, null, null);
    }

    /** The JDBC driver does not understand channel_binding; drop it so a pasted Neon string still works. */
    private static String dropUnsupported(String jdbc) {
        int q = jdbc.indexOf('?');
        if (q < 0) return jdbc;
        String params = Arrays.stream(jdbc.substring(q + 1).split("&"))
                .filter(p -> !p.startsWith("channel_binding="))
                .collect(Collectors.joining("&"));
        return params.isEmpty() ? jdbc.substring(0, q) : jdbc.substring(0, q) + "?" + params;
    }

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment env, SpringApplication app) {
        String raw = env.getProperty("DATABASE_URL");
        if (raw == null || raw.isBlank()) return;
        Resolved r = normalize(raw);
        Map<String, Object> props = new LinkedHashMap<>();
        props.put("spring.datasource.url", r.jdbcUrl());
        if (r.username() != null && isBlank(env.getProperty("DATABASE_USERNAME"))) props.put("spring.datasource.username", r.username());
        if (r.password() != null && isBlank(env.getProperty("DATABASE_PASSWORD"))) props.put("spring.datasource.password", r.password());
        if (r.jdbcUrl().startsWith("jdbc:postgresql:")) {
            props.put("spring.jpa.database-platform", "org.hibernate.dialect.PostgreSQLDialect");
        }
        env.getPropertySources().addFirst(new MapPropertySource("normalizedDatabaseUrl", props));
    }

    private static boolean isBlank(String s) { return s == null || s.isBlank(); }
}
