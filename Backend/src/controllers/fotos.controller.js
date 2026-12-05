import * as fotosService from '../services/fotos.service.js';
import path from 'path';

const UPLOADS_DIR = path.resolve(process.cwd(), process.env.UPLOADS_DIR || 'uploads/equipos');

export const obtenerImagen = (req, res) => {
    // basename descarta cualquier carpeta o ".." que venga en el nombre
    const nombreArchivo = path.basename(req.params.nombreArchivo);

    // con { root } Express rechaza cualquier ruta que intente salir de UPLOADS_DIR
    res.sendFile(nombreArchivo, { root: UPLOADS_DIR }, (err) => {
        if (err && !res.headersSent) {
            res.status(404).send("Imagen no encontrada");
        }
    });
};

export const upload = async (req, res) => {
    const { equipoId } = req.params;


    if (!req.files || req.files.length === 0) {
        return res.status(400).json({ message: 'No se proporcionaron imágenes' });
    }

    try {
        const promesas = req.files.map(file => fotosService.agregarFoto(equipoId, file));
        const resultados = await Promise.all(promesas);
        res.status(201).json(resultados);
    } catch (error) {
        res.status(500).json({ message: "Error al subir las fotos" });
    }
};

export const getByEquipo = async (req, res) => {
    const { equipoId } = req.params;
    const fotos = await fotosService.obtenerFotosPorEquipo(equipoId);
    res.json(fotos);
};

export const eliminar = async (req, res) => {
    try {
        const { fotoId } = req.params;
        await fotosService.eliminarFoto(fotoId);
        res.status(200).json({ message: "Foto eliminada" });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};