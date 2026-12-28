FROM node:24-slim
RUN mkdir /donnees && chown node:node /donnees && chmod 700 /donnees
WORKDIR /app
COPY serveur.mjs courriel.mjs sauvegarde.mjs ./
COPY public ./public
ENV DONNEES=/donnees HOTE=0.0.0.0 PORT=8080 PROXY=1 NODE_NO_WARNINGS=1
USER node
VOLUME /donnees
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD ["node", "-e", "fetch('http://127.0.0.1:8080/api/etat').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "serveur.mjs"]
