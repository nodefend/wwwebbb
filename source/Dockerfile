FROM php:8.3-apache
RUN docker-php-ext-install pdo_mysql && a2enmod rewrite headers && \
    printf "upload_max_filesize=6M\\npost_max_size=22M\\ndisplay_errors=Off\\n" > /usr/local/etc/php/conf.d/uploads.ini
ENV APACHE_DOCUMENT_ROOT=/var/www/html/public
RUN sed -ri -e 's!/var/www/html!${APACHE_DOCUMENT_ROOT}!g' /etc/apache2/sites-available/*.conf /etc/apache2/apache2.conf /etc/apache2/conf-available/*.conf
WORKDIR /var/www/html
COPY . .
RUN chmod -R a+rX app public tests && \
    mkdir -p storage/mail storage/uploads && chown -R www-data:www-data storage
