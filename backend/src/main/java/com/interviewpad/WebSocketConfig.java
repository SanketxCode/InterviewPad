package com.interviewpad;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.server.standard.ServletServerContainerFactoryBean;

@Configuration
@EnableWebSocket
public class WebSocketConfig implements WebSocketConfigurer {
    private final RoomSocketHandler handler;

    private final String[] origins;

    public WebSocketConfig(RoomSocketHandler handler,
                           @org.springframework.beans.factory.annotation.Value("${app.allowed-origins}") String[] origins) {
        this.handler = handler; this.origins = origins;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(handler, "/ws/rooms/{roomId}").setAllowedOrigins(origins);
    }

    @Bean
    public ServletServerContainerFactoryBean webSocketContainer() {
        ServletServerContainerFactoryBean c = new ServletServerContainerFactoryBean();
        c.setMaxBinaryMessageBufferSize(1024 * 1024);
        c.setMaxTextMessageBufferSize(1024 * 1024);
        return c;
    }
}
