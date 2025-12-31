const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const db = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;

// Crear carpeta uploads si no existe
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
}

// Configurar multer para subida de imágenes
const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadsDir),
    filename: (req, file, cb) => {
        const uniqueName = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueName + path.extname(file.originalname));
    }
});

const upload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB máximo
    fileFilter: (req, file, cb) => {
        const allowed = /jpeg|jpg|png|gif|webp/;
        const extOk = allowed.test(path.extname(file.originalname).toLowerCase());
        const mimeOk = allowed.test(file.mimetype);
        cb(null, extOk && mimeOk);
    }
});

// Middleware
app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(uploadsDir));

// POST - Agregar producto
app.post('/api/productos', upload.single('imagen'), (req, res) => {
    try {
        const { nombre, precio } = req.body;

        if (!nombre || !precio) {
            return res.status(400).json({ error: 'Nombre y precio son requeridos' });
        }

        const imagen = req.file ? req.file.filename : null;

        const stmt = db.prepare('INSERT INTO productos (nombre, precio, imagen) VALUES (?, ?, ?)');
        const result = stmt.run(nombre, parseFloat(precio), imagen);

        res.status(201).json({
            id: result.lastInsertRowid,
            nombre,
            precio: parseFloat(precio),
            imagen
        });
    } catch (error) {
        console.error('Error al agregar producto:', error);
        res.status(500).json({ error: 'Error al guardar el producto' });
    }
});

// GET - Buscar productos
app.get('/api/productos', (req, res) => {
    try {
        const { q } = req.query;
        let productos;

        if (q && q.trim()) {
            const stmt = db.prepare('SELECT * FROM productos WHERE nombre LIKE ? ORDER BY nombre');
            productos = stmt.all(`%${q.trim()}%`);
        } else {
            const stmt = db.prepare('SELECT * FROM productos ORDER BY created_at DESC LIMIT 50');
            productos = stmt.all();
        }

        res.json(productos);
    } catch (error) {
        console.error('Error al buscar productos:', error);
        res.status(500).json({ error: 'Error al buscar productos' });
    }
});

// PUT - Editar producto
app.put('/api/productos/:id', upload.single('imagen'), (req, res) => {
    try {
        const { id } = req.params;
        const { nombre, precio } = req.body;

        if (!nombre || !precio) {
            return res.status(400).json({ error: 'Nombre y precio son requeridos' });
        }

        // Verificar que el producto existe
        const existing = db.prepare('SELECT * FROM productos WHERE id = ?').get(id);
        if (!existing) {
            return res.status(404).json({ error: 'Producto no encontrado' });
        }

        let imagen = existing.imagen;

        // Si hay nueva imagen, eliminar la anterior y guardar la nueva
        if (req.file) {
            if (existing.imagen) {
                const oldPath = path.join(uploadsDir, existing.imagen);
                if (fs.existsSync(oldPath)) {
                    fs.unlinkSync(oldPath);
                }
            }
            imagen = req.file.filename;
        }

        const stmt = db.prepare('UPDATE productos SET nombre = ?, precio = ?, imagen = ? WHERE id = ?');
        stmt.run(nombre, parseFloat(precio), imagen, id);

        res.json({
            id: Number(id),
            nombre,
            precio: parseFloat(precio),
            imagen
        });
    } catch (error) {
        console.error('Error al editar producto:', error);
        res.status(500).json({ error: 'Error al editar el producto' });
    }
});

// DELETE - Eliminar producto
app.delete('/api/productos/:id', (req, res) => {
    try {
        const { id } = req.params;

        // Obtener producto para eliminar imagen
        const producto = db.prepare('SELECT * FROM productos WHERE id = ?').get(id);
        if (!producto) {
            return res.status(404).json({ error: 'Producto no encontrado' });
        }

        // Eliminar imagen si existe
        if (producto.imagen) {
            const imagePath = path.join(uploadsDir, producto.imagen);
            if (fs.existsSync(imagePath)) {
                fs.unlinkSync(imagePath);
            }
        }

        const stmt = db.prepare('DELETE FROM productos WHERE id = ?');
        stmt.run(id);

        res.json({ message: 'Producto eliminado correctamente' });
    } catch (error) {
        console.error('Error al eliminar producto:', error);
        res.status(500).json({ error: 'Error al eliminar el producto' });
    }
});

app.listen(PORT, () => {
    console.log(`API corriendo en http://localhost:${PORT}`);
});

