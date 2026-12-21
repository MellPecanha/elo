#!/bin/sh
# Copia o pacote montado em /pacote para a estrutura de pastas da hospedagem.
set -e
if [ ! -d /home/elo/publico ]; then
  mkdir -p /home/elo
  cp -R /pacote/publico /pacote/elo-privado /home/elo/
  cp /config.php /home/elo/elo-privado/config.php
fi
# Em http local, as regras de HTTPS ficam fora.
case "$ELO_ORIGIN" in
  http://*) sed -i '/# <https>/,/# <\/https>/d' /home/elo/publico/.htaccess ;;
esac
mkdir -p /home/elo/elo-privado/documentos
chown -R www-data /home/elo/elo-privado/documentos
exec apache2-foreground
