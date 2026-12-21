FROM php:8.3-apache
RUN docker-php-ext-install pdo_mysql && a2enmod rewrite headers
COPY apache.conf /etc/apache2/sites-available/000-default.conf
COPY php.ini /usr/local/etc/php/conf.d/elo.ini
COPY iniciar.sh /iniciar.sh
CMD ["sh", "/iniciar.sh"]
