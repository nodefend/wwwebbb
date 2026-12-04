<?php

function auth_book_start(string $title, string $subtitle, bool $interactive = false): void
{
    layout_head($title);
    ?>
    <link rel="stylesheet" href="/assets/css/login-open-book.css?v=3">
    <?php if ($interactive): ?>
        <script src="/assets/js/login-open-book.js?v=3" defer></script>
    <?php endif; ?>

    <main class="auth-layout login-open-book">
        <div class="auth-art">
            <a class="brand brand-auth" href="/">
                <span class="brand-symbol" aria-hidden="true">N</span>
                <span>Nếp <em>Notes</em></span>
            </a>
        </div>

        <div class="auth-form-side">
            <div class="login-stage">
                <div class="login-card-slot"<?= $interactive ? ' data-login-tilt' : '' ?>>
                    <section class="auth-card" aria-labelledby="auth-book-title"<?= $interactive ? ' data-login-face' : '' ?>>
                        <div class="login-bow" aria-hidden="true"><span></span></div>
                        <span class="login-charm" aria-hidden="true">♥</span>

                        <div class="login-paper">
                            <h1 id="auth-book-title"><?= e($title) ?></h1>
                            <p class="auth-subtitle"><?= e($subtitle) ?></p>
    <?php
}

function auth_book_end(bool $interactive = false): void
{
    ?>
                        </div>

                        <?php if ($interactive): ?>
                            <div class="login-desk-controls">
                                <?= icon('note', 19) ?>
                                <button class="login-motion-toggle" type="button" aria-label="Pause motion" title="Pause motion" hidden>
                                    <span class="login-motion-icon" aria-hidden="true"></span>
                                </button>
                            </div>
                        <?php endif; ?>
                    </section>
                </div>

            </div>
        </div>
    </main>
    <?php
    layout_foot();
}